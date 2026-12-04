package test

import (
	"os"
	"path/filepath"
	"testing"

	"menu-backend/config"
)

func writeFile(t *testing.T, dir, name, content string) {
	t.Helper()
	if err := os.WriteFile(filepath.Join(dir, name), []byte(content), 0o600); err != nil {
		t.Fatal(err)
	}
}

// clearConfigEnv empties the settings that make exports from the developer's own env files,
// so each test sees only the files it writes (empty variables are ignored by the loader)
func clearConfigEnv(t *testing.T) {
	for _, key := range []string{"DB_URL", "PORT", "ENVIRONMENT", "QR_SECRET_KEY", "JWT_SECRET", "FRONTEND_URL"} {
		t.Setenv(key, "")
	}
}

func TestConfig_EnvLocalOverridesEnv(t *testing.T) {
	clearConfigEnv(t)
	dir := t.TempDir()
	writeFile(t, dir, ".env", "DB_URL=postgres://remote.example.com/db\nPORT=9000\n")
	writeFile(t, dir, ".env.local", "DB_URL=postgres://azai:azai@localhost:5433/azai\n")

	cfg, err := config.LoadConfig(dir)
	if err != nil {
		t.Fatal(err)
	}
	if cfg.DBUrl != "postgres://azai:azai@localhost:5433/azai" {
		t.Fatalf("expected .env.local DB_URL to win, got %q", cfg.DBUrl)
	}
	if cfg.ServerPort != "9000" {
		t.Fatalf("expected values only in .env to be kept, got port %q", cfg.ServerPort)
	}
}

func TestConfig_WithoutEnvLocalUsesEnv(t *testing.T) {
	clearConfigEnv(t)
	withLocal := t.TempDir()
	writeFile(t, withLocal, ".env", "DB_URL=postgres://remote.example.com/db\n")
	writeFile(t, withLocal, ".env.local", "DB_URL=postgres://localhost/other\n")
	if _, err := config.LoadConfig(withLocal); err != nil {
		t.Fatal(err)
	}

	// A second load from another folder must not pick up the first folder's .env.local
	dir := t.TempDir()
	writeFile(t, dir, ".env", "DB_URL=postgres://remote.example.com/db\n")
	cfg, err := config.LoadConfig(dir)
	if err != nil {
		t.Fatal(err)
	}
	if cfg.DBUrl != "postgres://remote.example.com/db" {
		t.Fatalf("expected .env DB_URL, got %q", cfg.DBUrl)
	}
}

func TestConfig_EnvironmentVariablesWin(t *testing.T) {
	clearConfigEnv(t)
	dir := t.TempDir()
	writeFile(t, dir, ".env", "DB_URL=postgres://remote.example.com/db\n")
	writeFile(t, dir, ".env.local", "DB_URL=postgres://localhost/local\n")
	t.Setenv("DB_URL", "postgres://from-env/db")

	cfg, err := config.LoadConfig(dir)
	if err != nil {
		t.Fatal(err)
	}
	if cfg.DBUrl != "postgres://from-env/db" {
		t.Fatalf("expected the environment variable to win (as on Render), got %q", cfg.DBUrl)
	}
}

// In production the server must not start with the secrets written in the code
func TestConfig_ProductionRefusesDefaultSecrets(t *testing.T) {
	cases := map[string]string{
		"no secrets set":            "ENVIRONMENT=production\nDB_URL=postgres://db/prod\n",
		"default JWT secret":        "ENVIRONMENT=production\nDB_URL=postgres://db/prod\nJWT_SECRET=azai-restaurant-jwt-secret-key-32-chars\nQR_SECRET_KEY=a-real-qr-secret-0123456789abcdef\n",
		"default QR secret":         "ENVIRONMENT=production\nDB_URL=postgres://db/prod\nJWT_SECRET=a-real-jwt-secret-0123456789abcdef\nQR_SECRET_KEY=azai-restaurant-menu-qr-secret-key-32-chars\n",
		"no database in production": "ENVIRONMENT=production\nJWT_SECRET=a-real-jwt-secret-0123456789abcdef\nQR_SECRET_KEY=a-real-qr-secret-0123456789abcdef\n",
	}
	for name, env := range cases {
		t.Run(name, func(t *testing.T) {
			clearConfigEnv(t)
			dir := t.TempDir()
			writeFile(t, dir, ".env", env)
			if _, err := config.LoadConfig(dir); err == nil {
				t.Fatal("expected the production config to be refused")
			}
		})
	}
}

func TestConfig_ProductionStartsWithRealSecrets(t *testing.T) {
	clearConfigEnv(t)
	dir := t.TempDir()
	writeFile(t, dir, ".env", "ENVIRONMENT=production\nDB_URL=postgres://db/prod\nJWT_SECRET=a-real-jwt-secret-0123456789abcdef\nQR_SECRET_KEY=a-real-qr-secret-0123456789abcdef\n")
	cfg, err := config.LoadConfig(dir)
	if err != nil || cfg.JWTSecret != "a-real-jwt-secret-0123456789abcdef" {
		t.Fatalf("expected production to start with real secrets, got %+v %v", cfg, err)
	}
}

// Local development keeps working without any secrets set
func TestConfig_DevelopmentUsesDefaultSecrets(t *testing.T) {
	clearConfigEnv(t)
	dir := t.TempDir()
	writeFile(t, dir, ".env", "DB_URL=postgres://localhost/dev\n")
	cfg, err := config.LoadConfig(dir)
	if err != nil || cfg.Environment != "development" || cfg.JWTSecret == "" {
		t.Fatalf("expected development defaults, got %+v %v", cfg, err)
	}
}
