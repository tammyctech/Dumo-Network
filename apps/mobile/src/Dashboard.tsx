import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Alert, BackHandler, Linking, Platform, Pressable, StatusBar, Text, View } from "react-native";
import { WebView } from "react-native-webview";

// The user and admin dashboards are the website's own screens, shown inside the app,
// so both stay identical. The app's sign-in cookie is shared with this view.
const BRIDGE = `(function(){
  if(window.__pe)return;window.__pe=1;
  var post=function(type,value){window.ReactNativeWebView.postMessage(JSON.stringify({type:type,value:value}))};
  var path=function(){post("path",location.pathname)};
  ["pushState","replaceState"].forEach(function(n){var f=history[n];history[n]=function(){var r=f.apply(this,arguments);path();return r}});
  addEventListener("popstate",path);path();
  var theme=function(){post("dark",document.documentElement.classList.contains("dark"))};
  new MutationObserver(theme).observe(document.documentElement,{attributes:true,attributeFilter:["class"]});theme();
  // File downloads cannot be saved from inside the app, so say so instead of failing silently.
  var isDownload=function(a){return a&&(a.hasAttribute("download")||/^blob:/.test(a.href))};
  var click=HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click=function(){if(isDownload(this)){post("download");return}return click.apply(this,arguments)};
  document.addEventListener("click",function(e){var a=e.target.closest&&e.target.closest("a");if(isDownload(a)){e.preventDefault();post("download")}},true);
})();true;`;

type Props = { api: string; dark: boolean; onExit: () => void; onSignedOut: () => void };

export default function Dashboard({ api, dark, onExit, onSignedOut }: Props) {
  const web = useRef<WebView<{}>>(null);
  const canGoBack = useRef(false);
  const leaving = useRef(false);
  const [webDark, setWebDark] = useState(dark);
  const [busy, setBusy] = useState(true);
  const [failed, setFailed] = useState(false);
  const background = webDark ? "#0b1526" : "#ffffff";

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
    if (message.type === "dark") setWebDark(Boolean(message.value));
    else if (message.type === "download") Alert.alert("Not available in the app", "Downloading and printing files works on the PollEye website.");
    else if (message.type === "path" && !leaving.current) {
      // Signing out, or an expired session, brings back the app's own sign-in screen.
      if (message.value === "/login") { leaving.current = true; setBusy(true); setTimeout(onSignedOut, 800); }
      else if (message.value === "/" || message.value === "/public-app") { leaving.current = true; onExit(); }
    }
  };

  return <View style={{ flex: 1, backgroundColor: background, paddingTop: StatusBar.currentHeight ?? 20, paddingBottom: Platform.OS === "android" ? 12 : 0 }}>
    <StatusBar barStyle={webDark ? "light-content" : "dark-content"} backgroundColor={background} />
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
        injectedJavaScript={BRIDGE}
        onMessage={event => onMessage(event.nativeEvent.data)}
        onNavigationStateChange={state => { canGoBack.current = state.canGoBack; }}
        onShouldStartLoadWithRequest={request => {
          if (request.url.startsWith(api) || /^(about|blob|data):/.test(request.url)) return true;
          void Linking.openURL(request.url);
          return false;
        }}
        onLoadEnd={() => { if (!leaving.current) setBusy(false); }}
        onError={() => setFailed(true)}
        style={{ flex: 1, backgroundColor: background }}
      />
      {(busy || failed) && <View style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, backgroundColor: background, alignItems: "center", justifyContent: "center", gap: 14, padding: 24 }}>
        {failed ? <>
          <Text style={{ color: webDark ? "#edf3fa" : "#000000", textAlign: "center" }}>The dashboard could not be loaded. Check your internet connection.</Text>
          <Pressable onPress={() => { setFailed(false); setBusy(true); web.current?.reload(); }} style={{ backgroundColor: "#147d72", borderRadius: 12, paddingHorizontal: 24, paddingVertical: 14 }}><Text style={{ color: "#ffffff", fontWeight: "800" }}>Try again</Text></Pressable>
          <Pressable onPress={onExit} style={{ padding: 12 }}><Text style={{ color: "#147d72", fontWeight: "800" }}>Back to PollEye home</Text></Pressable>
        </> : <ActivityIndicator color="#147d72" size="large" />}
      </View>}
    </View>
  </View>;
}
