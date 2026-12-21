/* Panda Kids Wear — App Check (reCAPTCHA Enterprise / Fraud Defense)
   يفعّل التحقق من الطلبات قبل أي خدمة Firebase. لا يحتوي على أي منطق تجاري. */
(function () {
  var KEY = "6LeId00uAAAAAItXgVME5hu3vCrrIQKyqmgpf5gb";
  var CFG = {
    apiKey: "AIzaSyAevwXLWX2g0jbFCuqwTHAJtBE2LgWtVQA",
    authDomain: "boda-store-44a77.firebaseapp.com",
    projectId: "boda-store-44a77",
    storageBucket: "boda-store-44a77.firebasestorage.app",
    messagingSenderId: "503264801823",
    appId: "1:503264801823:web:f6300abe7c3ddddddcd12a"
  };
  try {
    if (!window.firebase || !firebase.appCheck) return;
    if (!firebase.apps.length) firebase.initializeApp(CFG);
    var P = firebase.appCheck.RecaptchaEnterpriseProvider || firebase.appCheck.ReCaptchaEnterpriseProvider;
    if (!P) return;
    firebase.appCheck().activate(new P(KEY), true);
    window.PKW_APPCHECK_ON = true;
  } catch (e) {
    window.PKW_APPCHECK_ERR = (e && e.message) || String(e);
  }
})();
