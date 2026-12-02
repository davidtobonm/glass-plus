# Claude-Code-like screens for the fake agents (text only, made up).
import sys
out = sys.argv[1]
O, G, D, B, R, X = "\033[38;5;173m", "\033[38;5;114m", "\033[2m", "\033[1m", "\033[38;5;203m", "\033[0m"
def box(lines, w=74):
    s = f"{D}╭{'─'*w}╮{X}\n"
    for l, n in lines: s += f"{D}│{X} {l}{' '*(w-1-n)}{D}│{X}\n"
    return s + f"{D}╰{'─'*w}╯{X}\n"
def head(proj, model="Opus 5.5"):
    t = f"{O}✻{X} {B}Claude Code{X}"; p = f"{D}~/code/{proj} · {model}{X}"
    return box([(t, 13), (p, len(f"~/code/{proj} · {model}"))]) + "\n"
def prompt(text=""):
    return "\n" + box([(f"> {text}", 2 + len(text))]) + f"  {D}? for shortcuts{X}\n"
def tool(name, arg, res):
    return f"{G}⏺{X} {B}{name}{X}({arg})\n  {D}⎿  {res}{X}\n\n"
def say(t): return f"{O}⏺{X} {t}\n\n"
def user(t): return f"{D}>{X} {t}\n\n"
S = {}
S["checkout"] = head("acme-web") + user("move checkout to server actions and keep the cart in sync") + \
  say("I'll move the checkout submit into a server action and drop the client fetch.") + \
  tool("Read", "src/app/checkout/page.tsx", "Read 142 lines") + tool("Read", "src/lib/stripe.ts", "Read 58 lines") + \
  tool("Update", "src/app/checkout/actions.ts", "Updated with 24 additions and 3 removals") + \
  tool("Update", "src/components/Cart.tsx", "Updated with 9 additions and 12 removals") + \
  f"{O}✶{X} {O}Wiring placeOrder into the form…{X} {D}(1m 48s · ↓ 4.1k tokens · esc to interrupt){X}\n" + prompt()
S["review"] = head("acme-web", "Sonnet 5.5") + user("review the checkout branch before I open the PR") + \
  tool("Bash", "git diff main --stat", "6 files changed, 212 insertions(+), 87 deletions(-)") + \
  say("The success page reads the order id from the query string. I'd like to run the e2e test for it.") + \
  f"{D}╭{'─'*74}╮{X}\n{D}│{X} {B}Bash command{X}{' '*61}{D}│{X}\n{D}│{X}   pnpm playwright test tests/checkout.spec.ts{' '*28}{D}│{X}\n{D}│{X}{' '*74}{D}│{X}\n" + \
  f"{D}│{X} Do you want to proceed?{' '*50}{D}│{X}\n{D}│{X} {O}❯ 1. Yes{X}{' '*65}{D}│{X}\n{D}│{X}   2. Yes, and don't ask again for pnpm playwright{' '*24}{D}│{X}\n{D}│{X}   3. No, and tell Claude what to do differently{' '*26}{D}│{X}\n{D}╰{'─'*74}╯{X}\n"
S["charges"] = head("billing-api") + user("add idempotency keys to POST /charges") + \
  tool("Write", "migrations/0007_idempotency.sql", "Wrote 14 lines") + tool("Update", "internal/charges/handler.go", "Updated with 31 additions and 4 removals") + \
  tool("Bash", "go test ./internal/charges/...", "ok  billing-api/internal/charges  0.41s") + \
  say("Done. A repeated key now returns the first charge instead of creating a new one, and the migration adds a unique index on (account_id, key).") + prompt()
S["webhooks"] = head("billing-api", "Fable 5.2") + user("why do retried webhooks double count refunds?") + \
  tool("Grep", "\"refund\" in internal/", "Found 9 matches in 4 files") + tool("Read", "internal/webhooks/refund.go", "Read 96 lines") + \
  f"{O}✢{X} {O}Tracing the retry path…{X} {D}(42s · ↓ 1.9k tokens · esc to interrupt){X}\n" + prompt()
S["tokens"] = head("design-system", "Sonnet 5.5") + user("rename the spacing tokens to the 4px scale") + \
  tool("Update", "src/tokens.css", "Updated with 18 additions and 18 removals") + \
  say("Renamed. space-1 to space-8 now map to 4–32px; Button and Card use the new names.") + prompt()
S["plan"] = head("infra", "Opus 5.5") + user("plan the move of the db to the new VPC") + \
  tool("Bash", "terraform plan -out=vpc.plan", "Plan: 4 to add, 1 to change, 2 to destroy.") + \
  f"{O}✻{X} {O}Checking the replica cutover order…{X} {D}(3m 05s · ↓ 7.8k tokens · esc to interrupt){X}\n" + prompt()
for k, v in S.items(): open(f"{out}/{k}.txt", "w").write(v)
