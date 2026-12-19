#!/usr/bin/env bash
set -e
cd /tmp
rm -rf pkw2
git clone -q https://github.com/dshdljfs-prog/panda-kids-wear.git pkw2
cd pkw2/worker/orders
export CLOUDFLARE_API_TOKEN=$(cat /tmp/cf.token)
export CLOUDFLARE_ACCOUNT_ID=6c9c089f81b3a2211f8d03d228fb05f9
npx --yes wrangler@3 deploy
echo DONE-DEPLOY
