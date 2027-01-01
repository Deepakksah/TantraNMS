# Security Policy

## Reporting a Vulnerability
Please **do not** open a public GitHub issue for security vulnerabilities.
Instead, use GitHub's **Private Vulnerability Reporting** (Repository → Security → Report a vulnerability) to disclose it responsibly.

## Hardening Recommendations for Self-Hosted Deployments
1. Change all default user passwords (`admin`, `operator`) immediately after first login.
2. Replace `JWT_SECRET` in `config.env` with a strong, randomly generated secret.
3. Use a strong PostgreSQL password in `DATABASE_URL`.
4. Restrict ports `8081`, `80`, `161`, `162`, and `514` to trusted management VLANs/subnets.
5. Only monitor networks and devices you own or have explicit authorization to manage.
