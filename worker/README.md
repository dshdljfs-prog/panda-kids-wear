# Panda Kids Wear — store assistant worker

Cloudflare Worker (Workers AI binding `AI`) that answers store questions from real catalogue data.
The API key never lives in the page: the browser posts a question plus the current catalogue snapshot,
and this worker calls `env.AI.run("@cf/meta/llama-3.1-8b-instruct", ...)`.

Deploy (owner):
  cd worker && npx wrangler deploy

Status: code ready; the Worker `panda-assistant` exists on the account but still runs the Hello World
template — this file has not been uploaded yet, and the `AI` binding is not attached.
