package httpapi

import (
	"math"
	"net"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"sync"
	"time"
)

// RateLimitConfig bounds anonymous calls to an endpoint. Each client gets its
// own token bucket, and a shared global bucket caps total spend even when
// client identities are missing or spoofed.
type RateLimitConfig struct {
	PerClientPerMinute float64
	PerClientBurst     int
	GlobalPerMinute    float64
	GlobalBurst        int
}

// DefaultPublicAIRateLimit protects the public RAG answer endpoint, where
// every accepted request pays for an embedding and a chat-model call.
func DefaultPublicAIRateLimit() RateLimitConfig {
	return RateLimitConfig{PerClientPerMinute: 4, PerClientBurst: 8, GlobalPerMinute: 60, GlobalBurst: 120}
}

// DefaultPublicPlanRateLimit protects the deterministic PSLE planner, which
// runs database queries but no model calls.
func DefaultPublicPlanRateLimit() RateLimitConfig {
	return RateLimitConfig{PerClientPerMinute: 30, PerClientBurst: 30, GlobalPerMinute: 600, GlobalBurst: 600}
}

func (c RateLimitConfig) normalized(fallback RateLimitConfig) RateLimitConfig {
	if c.PerClientPerMinute <= 0 {
		c.PerClientPerMinute = fallback.PerClientPerMinute
	}
	if c.PerClientBurst <= 0 {
		c.PerClientBurst = fallback.PerClientBurst
	}
	if c.GlobalPerMinute <= 0 {
		c.GlobalPerMinute = fallback.GlobalPerMinute
	}
	if c.GlobalBurst <= 0 {
		c.GlobalBurst = fallback.GlobalBurst
	}
	return c
}

type tokenBucket struct {
	tokens  float64
	updated time.Time
}

func (b *tokenBucket) refill(now time.Time, perMinute float64, burst int) {
	elapsed := now.Sub(b.updated).Minutes()
	if elapsed > 0 {
		b.tokens = math.Min(float64(burst), b.tokens+elapsed*perMinute)
		b.updated = now
	}
}

func (b *tokenBucket) wait(perMinute float64) time.Duration {
	missing := 1 - b.tokens
	if missing <= 0 {
		return 0
	}
	return time.Duration(missing / perMinute * float64(time.Minute))
}

const (
	limiterSweepInterval = time.Minute
	limiterMaxClients    = 50000
)

type publicRateLimiter struct {
	config    RateLimitConfig
	now       func() time.Time
	mu        sync.Mutex
	global    tokenBucket
	clients   map[string]*tokenBucket
	lastSweep time.Time
}

func newPublicRateLimiter(config RateLimitConfig) *publicRateLimiter {
	config = config.normalized(DefaultPublicAIRateLimit())
	return &publicRateLimiter{
		config:  config,
		now:     time.Now,
		global:  tokenBucket{tokens: float64(config.GlobalBurst)},
		clients: make(map[string]*tokenBucket),
	}
}

// allow spends one token from both the client and global buckets, or neither.
// A rejected request reports how long the caller should wait.
func (l *publicRateLimiter) allow(client string) (bool, time.Duration) {
	l.mu.Lock()
	defer l.mu.Unlock()
	now := l.now()
	if l.global.updated.IsZero() {
		l.global.updated = now
	}
	l.sweep(now)

	bucket, ok := l.clients[client]
	if !ok {
		bucket = &tokenBucket{tokens: float64(l.config.PerClientBurst), updated: now}
		l.clients[client] = bucket
	}
	bucket.refill(now, l.config.PerClientPerMinute, l.config.PerClientBurst)
	l.global.refill(now, l.config.GlobalPerMinute, l.config.GlobalBurst)

	if bucket.tokens < 1 {
		return false, bucket.wait(l.config.PerClientPerMinute)
	}
	if l.global.tokens < 1 {
		return false, l.global.wait(l.config.GlobalPerMinute)
	}
	bucket.tokens--
	l.global.tokens--
	return true, 0
}

// sweep drops clients whose buckets have fully refilled, so idle visitors do
// not accumulate in memory.
func (l *publicRateLimiter) sweep(now time.Time) {
	if now.Sub(l.lastSweep) < limiterSweepInterval && len(l.clients) < limiterMaxClients {
		return
	}
	l.lastSweep = now
	fullAfter := time.Duration(float64(l.config.PerClientBurst) / l.config.PerClientPerMinute * float64(time.Minute))
	for key, bucket := range l.clients {
		if now.Sub(bucket.updated) >= fullAfter {
			delete(l.clients, key)
		}
	}
}

func (l *publicRateLimiter) middleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		ok, retryAfter := l.allow(clientKey(r))
		if !ok {
			seconds := max(int(math.Ceil(retryAfter.Seconds())), 1)
			w.Header().Set("Retry-After", strconv.Itoa(seconds))
			writeError(w, http.StatusTooManyRequests, "too many requests; try again later")
			return
		}
		next.ServeHTTP(w, r)
	})
}

// clientKey identifies the caller by IP. RemoteAddr has already been replaced
// by chi's RealIP middleware when the web server forwards the visitor's IP.
func clientKey(r *http.Request) string {
	if host, _, err := net.SplitHostPort(r.RemoteAddr); err == nil {
		return host
	}
	return r.RemoteAddr
}

// rejectCrossSiteWrites blocks state-changing browser requests that come from
// another site. Server-to-server calls from the Next.js layer carry neither an
// Origin nor Sec-Fetch-Site header and are allowed through.
func rejectCrossSiteWrites(allowedOrigins []string) func(http.Handler) http.Handler {
	allowed := make(map[string]bool, len(allowedOrigins))
	for _, origin := range allowedOrigins {
		if normalized := normalizeOrigin(origin); normalized != "" {
			allowed[normalized] = true
		}
	}
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			switch r.Method {
			case http.MethodGet, http.MethodHead, http.MethodOptions:
				next.ServeHTTP(w, r)
				return
			}
			if strings.EqualFold(r.Header.Get("Sec-Fetch-Site"), "cross-site") {
				writeError(w, http.StatusForbidden, "cross-site request rejected")
				return
			}
			if origin := r.Header.Get("Origin"); origin != "" && !allowed[normalizeOrigin(origin)] {
				writeError(w, http.StatusForbidden, "request origin is not allowed")
				return
			}
			next.ServeHTTP(w, r)
		})
	}
}

func normalizeOrigin(raw string) string {
	parsed, err := url.Parse(strings.TrimSpace(raw))
	if err != nil || parsed.Scheme == "" || parsed.Host == "" {
		return ""
	}
	return strings.ToLower(parsed.Scheme + "://" + parsed.Host)
}
