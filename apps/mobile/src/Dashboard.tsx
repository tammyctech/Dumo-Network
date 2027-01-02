import { C } from "./brand";
import React, { useEffect, useRef, useState } from "react";
import { BackHandler, Linking, Platform, Pressable, StatusBar, View } from "react-native";
import { showDialog } from "./dialog";
import { Text } from "./text";
import { WebView } from "react-native-webview";

// Makes the website look like the app: the app's theme and the phone's own font, and no
// full-screen loaders. Runs before the page draws, and again after it loads.
const appearance = (dark: boolean) => `(function(){
  var mode="${dark ? "dark" : "light"}",root=document.documentElement;
  if(!root)return;
  try{localStorage.setItem("polleye-theme",mode);localStorage.setItem("polleye-theme-user-set","true")}catch(e){}
  if(!document.getElementById("pe-app-style")){
    var style=document.createElement("style");style.id="pe-app-style";
    style.textContent='body,body *{font-family:Roboto,sans-serif!important}h1,h2,h3,h4,h5,h6{font-weight:700!important}html,body{overscroll-behavior-y:contain}.app-loading-screen,.min-h-screen:has(> div > .animate-spin){visibility:hidden!important}';
    root.appendChild(style);
  }
})();true;`;

// Drag down from the top of a page to reload it.
const PULL = `(function(){
  if(window.__pull)return;window.__pull=1;
  var start=null,distance=0,typed=false,path=location.pathname;
  var dot=document.createElement("div");
  dot.style.cssText="position:fixed;left:50%;top:-52px;width:40px;height:40px;margin-left:-20px;border-radius:50%;background:#fff;box-shadow:0 2px 8px rgba(0,0,0,.25);z-index:2147483647;pointer-events:none;display:none";
  var ring=document.createElement("div");
  ring.style.cssText="position:absolute;left:9px;top:9px;width:16px;height:16px;border-radius:50%;border:3px solid #0F766E;border-right-color:transparent";
  dot.appendChild(ring);document.body.appendChild(dot);
  var hide=function(){start=null;distance=0;dot.style.display="none"};
  var atTop=function(el){
    for(;el&&el!==document.body&&el!==document.documentElement;el=el.parentElement){
      if(el.scrollTop>0||el.matches('[role="dialog"],.viewport-popup,aside,input,textarea,select'))return false;
    }
    return (window.scrollY||document.documentElement.scrollTop)<=0;
  };
  document.addEventListener("input",function(){typed=true},true);
  document.addEventListener("touchstart",function(e){
    if(location.pathname!==path){path=location.pathname;typed=false}
    start=e.touches.length===1&&atTop(e.target)?{x:e.touches[0].clientX,y:e.touches[0].clientY}:null;
  },{passive:true});
  document.addEventListener("touchmove",function(e){
    if(!start)return;
    var dx=e.touches[0].clientX-start.x,dy=e.touches[0].clientY-start.y;
    if(dy<=0||Math.abs(dx)>dy){distance=0;dot.style.display="none";return}
    distance=Math.min(dy*0.5,100);
    dot.style.display="block";dot.style.transform="translateY("+distance+"px)";ring.style.transform="rotate("+distance*4+"deg)";
  },{passive:true});
  document.addEventListener("touchcancel",hide,{passive:true});
  document.addEventListener("touchend",function(){
    if(!start||distance<70){hide();return}
    start=null;
    if(typed&&!confirm("Refresh this page? What you have typed will be lost.")){hide();return}
    ring.animate([{transform:"rotate(0deg)"},{transform:"rotate(360deg)"}],{duration:700,iterations:Infinity});
    location.reload();
  },{passive:true});
})();true;`;

// The user and admin dashboards are the website's own screens, shown inside the app,
// so both stay identical. The app's sign-in cookie is shared with this view.
const BRIDGE = `(function(){
  if(window.__pe)return;window.__pe=1;
  var post=function(type,value){window.ReactNativeWebView.postMessage(JSON.stringify({type:type,value:value}))};
  var path=function(){post("path",location.pathname)};
  ["pushState","replaceState"].forEach(function(n){var f=history[n];history[n]=function(){var r=f.apply(this,arguments);path();return r}});
  addEventListener("popstate",path);path();
  // Report later theme changes, so the website's own switch also changes the app.
  var shown=document.documentElement.classList.contains("dark");
  new MutationObserver(function(){var now=document.documentElement.classList.contains("dark");if(now!==shown){shown=now;post("dark",now)}}).observe(document.documentElement,{attributes:true,attributeFilter:["class"]});
  // File downloads cannot be saved from inside the app, so say so instead of failing silently.
  var isDownload=function(a){return a&&(a.hasAttribute("download")||/^blob:/.test(a.href))};
  var click=HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click=function(){if(isDownload(this)){post("download");return}return click.apply(this,arguments)};
  document.addEventListener("click",function(e){var a=e.target.closest&&e.target.closest("a");if(isDownload(a)){e.preventDefault();post("download")}},true);
})();true;`;

// If the page drew before the app's theme was saved, load it once more in the right one.
const matchTheme = (dark: boolean) => `(function(){
  var wrong=document.documentElement.classList.contains("dark")!==${dark};
  try{if(wrong&&!sessionStorage.getItem("pe-theme-reload")){sessionStorage.setItem("pe-theme-reload","1");location.reload()}else if(!wrong){sessionStorage.removeItem("pe-theme-reload")}}catch(e){}
})();true;`;

type Props = { api: string; dark: boolean; onTheme: (dark: boolean) => void; onExit: () => void; onSignedOut: () => void };

export default function Dashboard({ api, dark, onTheme, onExit, onSignedOut }: Props) {
  const web = useRef<WebView<{}>>(null);
  const canGoBack = useRef(false);
  const leaving = useRef(false);
  const [covered, setCovered] = useState(false);
  const [failed, setFailed] = useState(false);
  const background = dark ? "#0b1526" : C.background;

  useEffect(() => {
    const back = BackHandler.addEventListener("hardwareBackPress", () => {
      if (canGoBack.current) web.current?.goBack(); else onExit();
      return true;
    });
    return () => back.remove();
  }, [onExit]);

  const onMessage = (data: string) => {
    let message: { type: string; value?: unknown };
    try { message = JSON.parse(data); } catch { return; }
    if (message.type === "dark") onTheme(Boolean(message.value));
    else if (message.type === "download") showDialog("Not available in the app", "Downloading and printing files works on the PollEye website.");
    else if (message.type === "path" && !leaving.current) {
      // Signing out, or an expired session, brings back the app's own sign-in screen.
      if (message.value === "/login") { leaving.current = true; setCovered(true); setTimeout(onSignedOut, 800); }
      else if (message.value === "/" || message.value === "/public-app") { leaving.current = true; onExit(); }
    }
  };

  return <View style={{ flex: 1, backgroundColor: background, paddingTop: StatusBar.currentHeight ?? 20, paddingBottom: Platform.OS === "android" ? 12 : 0 }}>
    <StatusBar barStyle={dark ? "light-content" : "dark-content"} backgroundColor={background} />
    <View style={{ flex: 1 }}>
      <WebView
        ref={web}
        source={{ uri: api + "/dashboard" }}
        javaScriptEnabled
        domStorageEnabled
        sharedCookiesEnabled
        thirdPartyCookiesEnabled
        allowsBackForwardNavigationGestures
        setSupportMultipleWindows={false}
        injectedJavaScriptBeforeContentLoaded={appearance(dark)}
        injectedJavaScript={appearance(dark) + matchTheme(dark) + BRIDGE + PULL}
        onMessage={event => onMessage(event.nativeEvent.data)}
        onNavigationStateChange={state => { canGoBack.current = state.canGoBack; }}
        onShouldStartLoadWithRequest={request => {
          if (request.url.startsWith(api) || /^(about|blob|data):/.test(request.url)) return true;
          void Linking.openURL(request.url);
          return false;
        }}
        onError={() => setFailed(true)}
        style={{ flex: 1, backgroundColor: background }}
      />
      {(covered || failed) && <View style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, backgroundColor: background, alignItems: "center", justifyContent: "center", gap: 14, padding: 24 }}>
        {failed && <>
          <Text style={{ color: dark ? "#edf3fa" : "#000000", textAlign: "center" }}>The dashboard could not be loaded. Check your internet connection.</Text>
          <Pressable onPress={() => { setFailed(false); web.current?.reload(); }} style={{ backgroundColor: C.primary, borderRadius: 12, paddingHorizontal: 24, paddingVertical: 14 }}><Text style={{ color: "#ffffff", fontWeight: "700" }}>Try Again</Text></Pressable>
          <Pressable onPress={onExit} style={{ padding: 12 }}><Text style={{ color: C.primary, fontWeight: "700" }}>Back to PollEye Home</Text></Pressable>
        </>}
      </View>}
    </View>
  </View>;
}
