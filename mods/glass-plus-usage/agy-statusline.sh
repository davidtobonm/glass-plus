#!/bin/bash
# Antigravity CLI statusLine for the agent-usage mod: keeps the quota agy reports
# (~/.local/state/herdr-agent-usage/antigravity/<terminal>.json) and prints a short line.
input=$(cat)
d="$HOME/.local/state/herdr-agent-usage/antigravity"; t="${HC_TERMINAL_ID:-other}"
case "$t" in ''|*[!A-Za-z0-9]*) t=other ;; esac
mkdir -p "$d" && echo "$input" | jq -c '{at: (now | floor), conversation: .conversation_id, email, plan: .plan_tier,
  model: .model.display_name, ctx: .context_window.total_input_tokens, ctx_size: .context_window.context_window_size,
  ctx_pct: .context_window.used_percentage, quota}' > "$d/$t.json.tmp" 2>/dev/null && mv "$d/$t.json.tmp" "$d/$t.json"
echo "$input" | jq -r '[(.quota // {}) | to_entries[] | "\(.key | sub("-weekly$"; "")) \(((1 - .value.remaining_fraction) * 100) | round)%"]
  | join(" · ") | if . == "" then "" else . + " used" end' 2>/dev/null
