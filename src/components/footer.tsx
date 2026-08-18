import Link from "next/link";

export function Footer() {
  return <footer className="site-footer"><div className="container footer-grid">
    <div><h2 className="serif">狮城升学指南</h2><p>为新加坡本地与国际家庭提供学校和升学规划数据。</p></div>
    <div><h3>教育阶段</h3><div className="footer-links"><Link href="/guides/p1-registration">P1 Registration</Link><Link href="/guides/aeis">AEIS</Link><Link href="/guides/dsa">DSA</Link><Link href="/schools?level=university">大学 IGP</Link></div></div>
    <div><h3>更多内容</h3><div className="footer-links"><Link href="/knowledge">升学知识库</Link><Link href="/news">教育资讯</Link><Link href="/calendar">学年日历</Link><Link href="/methodology">指标说明</Link><Link href="/sitemap.xml">Sitemap</Link></div></div>
  </div><div className="footer-bottom"><div className="container">数据仅用于教育规划，不构成录取保证。请以 MOE 与学校当年公布为准。</div></div></footer>;
}
