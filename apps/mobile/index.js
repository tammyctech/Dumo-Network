import "./src/webShims";
import React, { useEffect, useState } from "react";
import { registerRootComponent } from "expo";
import { loadBrand } from "./src/brand";

// The saved colours and font are read first, because screens pick them up as they load.
function Root() {
  const [App, setApp] = useState(null);
  useEffect(() => { loadBrand().finally(() => setApp(() => require("./App").default)); }, []);
  return App ? React.createElement(App) : null;
}

registerRootComponent(Root);
