#!/usr/bin/env bash
# تنظيف اختياري: بيمسح مفاتيح Service Account اللي اسمها يبدأ بـ panda-orders-key،
# ومش بيمسح مفتاح الـWorker الشغال (ده اسمه مختلف ومحفوظ في السر).
# لو محتاج تمسح كل المفاتيح القديمة يدويًا: gcloud iam service-accounts keys list --iam-account=...
SA=panda-orders@boda-store-44a77.iam.gserviceaccount.com
for k in $(gcloud iam service-accounts keys list --iam-account=$SA --managed-by=user --format="value(name,displayName)" | awk '$2 ~ /^panda-orders-key/ {print $1}'); do
  echo "deleting temp key $k"
  gcloud iam service-accounts keys delete "$k" -q --iam-account=$SA || true
done
rm -f /tmp/sa.json /tmp/cf.token
echo "CLEANED-TEMP-ONLY"
