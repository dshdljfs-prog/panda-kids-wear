#!/usr/bin/env bash
# نشر كاتب الطلبات: مفتاح الـService Account بيتحط سر في الـWorker ومايتخزنش في أي مكان تاني.
set -e
PROJECT=boda-store-44a77
SA=panda-orders@${PROJECT}.iam.gserviceaccount.com
echo "== 1/6 project"
gcloud config set project $PROJECT --quiet
echo "== 2/6 iam"
gcloud projects add-iam-policy-binding $PROJECT --member="serviceAccount:$SA" --role="roles/datastore.user" --quiet 2>&1 | tail -2
echo "== 3/6 key"
gcloud iam service-accounts keys create /tmp/sa.json --iam-account=$SA
echo "== 4/6 wrangler"
npm i -g wrangler >/dev/null 2>&1 || true
wrangler --version || true
echo "== 5/6 login"
wrangler login < /dev/null || true
echo "== 6/6 deploy"
rm -rf /tmp/pkw && git clone -q https://github.com/dshdljfs-prog/panda-kids-wear.git /tmp/pkw
cd /tmp/pkw/worker/orders
wrangler deploy
wrangler secret put FIREBASE_SA_JSON < /tmp/sa.json
rm -f /tmp/sa.json
echo "DONE-PANDA-ORDERS"
