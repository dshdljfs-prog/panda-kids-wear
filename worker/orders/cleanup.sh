#!/usr/bin/env bash
# تنظيف: حذف مفاتيح الـService Account اللي اتعملت في الجلسة وملف المفتاح
SA=panda-orders@boda-store-44a77.iam.gserviceaccount.com
for k in $(gcloud iam service-accounts keys list --iam-account=$SA --managed-by=user --format="value(name)"); do
  gcloud iam service-accounts keys delete "$k" -q --iam-account=$SA || true
done
rm -f /tmp/sa.json /tmp/d.sh
echo "CLEANED"; gcloud iam service-accounts keys list --iam-account=$SA --managed-by=user --format="value(name)" | wc -l
