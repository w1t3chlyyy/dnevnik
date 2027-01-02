package app.larpix.chat;
import android.app.Activity;
import android.os.Bundle;
import android.content.*;
import android.net.Uri;
import android.webkit.*;
import android.view.WindowInsets;
import android.widget.Toast;

public class MainActivity extends Activity {
 WebView web;
 ValueCallback<Uri[]> pending;
 public void onCreate(Bundle b){
  super.onCreate(b);
  web=new WebView(this);
  web.setBackgroundColor(0xff07101f);
  setContentView(web);
  if(android.os.Build.VERSION.SDK_INT>=35) web.setOnApplyWindowInsetsListener((view,i)->{
   android.graphics.Insets in=i.getInsets(WindowInsets.Type.systemBars()|WindowInsets.Type.displayCutout()|WindowInsets.Type.ime());
   view.setPadding(in.left,in.top,in.right,in.bottom);return WindowInsets.CONSUMED;
  });
  WebSettings settings=web.getSettings();
  settings.setJavaScriptEnabled(true);
  settings.setDomStorageEnabled(true);
  settings.setAllowFileAccess(false);
  settings.setAllowContentAccess(false);
  settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
  web.setWebViewClient(new WebViewClient(){
   public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest r){
    Uri url=r.getUrl();
    if("https".equals(url.getScheme())&&"larpixbot.vercel.app".equals(url.getHost())&& !"/api/mobile/bot".equals(url.getPath()))return false;
    if(r.isForMainFrame()&&("https".equals(url.getScheme())||"tg".equals(url.getScheme())))
     try{startActivity(new Intent(Intent.ACTION_VIEW,url));}catch(ActivityNotFoundException ex){Toast.makeText(MainActivity.this,"Нет приложения для ссылки",Toast.LENGTH_SHORT).show();}
    return true;
   }
   public void onReceivedError(WebView v,WebResourceRequest r,WebResourceError error){
    if(r.isForMainFrame())new android.app.AlertDialog.Builder(MainActivity.this).setMessage("Проверь подключение к сети").setPositiveButton("Повторить",(d,n)->v.reload()).show();
   }
  });
  web.setWebChromeClient(new WebChromeClient(){
   public boolean onShowFileChooser(WebView v,ValueCallback<Uri[]> cb,FileChooserParams p){
    if(pending!=null)pending.onReceiveValue(null);
    pending=cb;
    try{startActivityForResult(p.createIntent(),8);return true;}catch(Exception e){pending=null;return false;}
   }
  });
  web.loadUrl("https://larpixbot.vercel.app/mobile");
 }
 protected void onActivityResult(int request,int result,Intent data){
  if(request==8&&pending!=null){
   Uri[] files=WebChromeClient.FileChooserParams.parseResult(result,data);
   if(files!=null)for(Uri u:files)if(!"content".equals(u.getScheme())){files=null;break;}
   pending.onReceiveValue(files);pending=null;
  }
 }
 protected void onPause(){CookieManager.getInstance().flush();super.onPause();}
 public void onBackPressed(){if(web.canGoBack())web.goBack();else super.onBackPressed();}
}
