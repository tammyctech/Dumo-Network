import React, { forwardRef, useImperativeHandle } from "react";

// The site's security policy blocks scripts inside frames, so taps are wired up from outside.
export const WebView = forwardRef<any, any>(function WebView({ source, onMessage, onLoadEnd }, ref) {
  useImperativeHandle(ref, () => ({ reload() {}, goBack() {}, injectJavaScript() {}, postMessage() {} }));
  if (source?.uri) return <a href={source.uri} style={{ padding: 16, fontWeight: 700 }}>Open this page</a>;
  const wire = (event: any) => {
    const doc = event.target.contentDocument as Document | null;
    doc?.querySelectorAll("path[data-name]").forEach(path => path.addEventListener("click", () => {
      doc.querySelectorAll("path.on").forEach(other => other.classList.remove("on"));
      path.classList.add("on");
      onMessage?.({ nativeEvent: { data: path.getAttribute("data-name") } });
    }));
    onLoadEnd?.();
  };
  return <iframe title="PollEye graphic" sandbox="allow-same-origin" srcDoc={source?.html} onLoad={wire} style={{ border: 0, width: "100%", height: "100%", flex: 1 }} />;
});
export type WebView<T = {}> = any;
