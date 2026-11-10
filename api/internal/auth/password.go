package auth

import (
	"errors"
	"strings"

	"golang.org/x/crypto/bcrypt"
)

const (
	minimumPasswordLength = 8
	maximumPasswordLength = 72
)

func validatePassword(value string) error {
	if len(value) < minimumPasswordLength || len(value) > maximumPasswordLength {
		return errors.New("password must contain 8 to 72 characters")
	}
	if strings.TrimSpace(value) == "" {
		return errors.New("password must not be blank")
	}
	return nil
}

func hashPassword(value string) (string, error) {
	if err := validatePassword(value); err != nil {
		return "", err
	}
	hash, err := bcrypt.GenerateFromPassword([]byte(value), bcrypt.DefaultCost)
	return string(hash), err
}

func verifyPassword(hash, value string) bool {
	return hash != "" && bcrypt.CompareHashAndPassword([]byte(hash), []byte(value)) == nil
}
