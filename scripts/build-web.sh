#!/bin/sh
# Rebuilds the web copy of the mobile app into frontend/public/app.
set -e
cd "$(dirname "$0")/../apps/mobile"
cp app.json /tmp/app.json.orig
trap 'cp /tmp/app.json.orig app.json' EXIT
node -e 'const f=require("fs"),j=JSON.parse(f.readFileSync("app.json"));j.expo.experiments={...j.expo.experiments,baseUrl:"/app"};f.writeFileSync("app.json",JSON.stringify(j))'
rm -rf dist ../../frontend/public/app
npx expo export -p web
# Git and Vercel skip folders called node_modules.
[ -d dist/assets/node_modules ] && mv dist/assets/node_modules dist/assets/vendor
sed -i 's#assets/node_modules#assets/vendor#g' dist/_expo/static/js/web/*.js
cp -r dist ../../frontend/public/app
rm -rf dist
