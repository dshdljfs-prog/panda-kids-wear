/* صفحة الصيانة: بترجّع الزائر للمتجر لوحده أول ما المتجر يفتح */
PKW.boot("maintenance.html").then(function(){
  var b = document.getElementById("waBtn");
  if (b) b.href = PKW.waGeneral();
  /* لو الصيانة اتقفلت، الصفحة دي ترجّع الزائر للمتجر على طول — وبتعيد المحاولة كل ٢٠ ثانية */
  var back = function(){
    try {
      PKW.db.collection("pkw_public").doc("config").get().then(function(d){
        if (d.exists && d.data().maintenance !== true) location.replace("index.html");
      }).catch(function(){});
    } catch (e) {}
  };
  back();
  setInterval(back, 20000);
});
