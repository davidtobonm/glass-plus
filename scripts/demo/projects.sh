#!/bin/bash
# Mock projects for the preview: a few files each, a git repo with uncommitted changes.
set -e
C="$1/code"
mk() { mkdir -p "$(dirname "$C/$1")"; printf '%s\n' "${2:-// $1}" > "$C/$1"; }
for f in acme-web/package.json acme-web/README.md acme-web/src/app/page.tsx acme-web/src/app/layout.tsx \
  acme-web/src/app/checkout/page.tsx acme-web/src/app/checkout/actions.ts acme-web/src/components/Cart.tsx \
  acme-web/src/components/Button.tsx acme-web/src/lib/stripe.ts acme-web/src/lib/format.ts acme-web/tests/checkout.spec.ts \
  billing-api/go.mod billing-api/README.md billing-api/cmd/server/main.go billing-api/internal/charges/handler.go \
  billing-api/internal/charges/idempotency.go billing-api/internal/charges/handler_test.go billing-api/migrations/0007_idempotency.sql \
  design-system/package.json design-system/src/tokens.css design-system/src/Button.tsx design-system/src/Card.tsx \
  infra/main.tf infra/variables.tf infra/modules/db/main.tf infra/README.md; do mk "$f"; done
for p in acme-web billing-api design-system infra; do
  (cd "$C/$p" && git init -q && git -c user.name=demo -c user.email=demo@example.com add -A && git -c user.name=demo -c user.email=demo@example.com commit -qm init)
done
echo "export async function placeOrder(cart) { /* server action */ }" >> "$C/acme-web/src/app/checkout/actions.ts"
echo "// sticky summary" >> "$C/acme-web/src/components/Cart.tsx"
mk acme-web/src/app/checkout/success/page.tsx
echo "func checkKey(k string) bool { return k != \"\" }" >> "$C/billing-api/internal/charges/idempotency.go"
echo "-- index on key" >> "$C/billing-api/migrations/0007_idempotency.sql"
