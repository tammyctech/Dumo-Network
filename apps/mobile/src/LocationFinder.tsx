import React, { useEffect, useMemo, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { ActivityIndicator, Pressable, View } from "react-native";
import { AppIcon } from "./ui";
import { currentPosition, locationAvailable } from "./location";
import { Button, Card, Input, Notice, Screen, T, theme } from "./ui";

type Unit = { id:number; code:string; name:string; lga:string; ward:string };
const POLLING_UNIT_KEY = "polleye.community.polling-unit.v1";
type Nearby = Unit & { distance_m:number; latitude:number; longitude:number };
type SearchResult = { units:Nearby[]; count:number; limited:boolean; accuracy_m:number; mapped_count:number; total_count:number };

export default function LocationFinder({api,dark,onBack,onSaved}:{api:string;dark:boolean;onBack?:()=>void;onSaved?:(unit:Unit)=>void}) {
  const t=theme(dark);
  const [units,setUnits]=useState<Unit[]>([]);
  const [nearby,setNearby]=useState<SearchResult|null>(null);
  const [query,setQuery]=useState("");
  const [busy,setBusy]=useState(false);
  const [saving,setSaving]=useState(false);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState("");
  const [selected,setSelected]=useState<Unit|null>(null);
  const [saved,setSaved]=useState<Unit|null>(null);
  const [changing,setChanging]=useState(false);

  useEffect(()=>{let active=true;fetch(api+"/api/public-result-reports/options",{headers:{Accept:"application/json"}})
    .then(async r=>{if(!r.ok)throw new Error("Polling-unit list is temporarily unavailable.");return r.json();})
    .then(d=>{if(active)setUnits(Array.isArray(d.polling_units)?d.polling_units:[]);})
    .catch(e=>{if(active)setError(e instanceof Error?e.message:"Could not load polling units.");})
    .finally(()=>{if(active)setLoading(false);});
    return()=>{active=false;};},[api]);

  useEffect(()=>{let active=true;AsyncStorage.getItem(POLLING_UNIT_KEY).then(raw=>{
    if(!active||!raw)return;
    try{const u=JSON.parse(raw) as Unit;if(u&&Number.isFinite(Number(u.id))&&u.code&&u.name&&u.lga&&u.ward){setSelected(u);setSaved(u);}}
    catch{if(active)setError("Your previously saved polling unit could not be read. Please select it again.");}
  }).catch(()=>{if(active)setError("Could not read your saved polling unit from this device.");});
    return()=>{active=false;};},[]);

  const matches=useMemo(()=>query.trim()?units.filter(u=>[u.name,u.code,u.lga,u.ward].join(" ").toLowerCase().includes(query.trim().toLowerCase())).slice(0,60):[],[units,query]);
  const locate=async()=>{
    setBusy(true);setError("");setNearby(null);
    try{
      if(!locationAvailable())throw new Error("This installed app does not include native GPS support yet. Manual search is available now; GPS will work after the next APK rebuild.");
      const position=await currentPosition();
      const response=await fetch(api+"/api/nearby-polling-units/search",{method:"POST",headers:{"Content-Type":"application/json",Accept:"application/json"},body:JSON.stringify({...position,radius_km:0.5})});
      if(!response.ok){let message="Nearby polling units are temporarily unavailable.";try{const body=await response.json();if(typeof body.detail==="string")message=body.detail;}catch{}throw new Error(message);}
      setNearby(await response.json() as SearchResult);
    }catch(e){setError(e instanceof Error?e.message:"Could not determine your location. Check GPS permissions and try again.");}
    finally{setBusy(false);}
  };
  const save=async(u:Unit)=>{
    if(saving)return;
    setSaving(true);setError("");setSelected(u);setSaved(null);
    try{
      const value=JSON.stringify(u);
      await AsyncStorage.setItem(POLLING_UNIT_KEY,value);
      const stored=await AsyncStorage.getItem(POLLING_UNIT_KEY);
      if(stored!==value)throw new Error("The device did not confirm the saved polling unit. Please try again.");
      setSaved(u);
      setChanging(false);
      onSaved?.(u);
    }catch(e){setError(e instanceof Error?e.message:"Could not save your polling unit on this device. Please try again.");}
    finally{setSaving(false);}
  };
  const row=(u:Unit,distance?:number)=><Pressable key={u.id} disabled={saving} onPress={()=>void save(u)} style={{padding:13,borderRadius:13,borderWidth:1,borderColor:selected?.id===u.id?t.green:t.border,backgroundColor:selected?.id===u.id?t.greenSoft:t.card,marginTop:8,opacity:saving?.65:1}}>
    <View style={{flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:8}}><View style={{flex:1}}><T t={t} bold>{u.name}</T><T t={t} size={12} muted>{u.code} · {u.ward} · {u.lga}</T></View>{distance!==undefined&&<T t={t} color={t.green} bold>{distance<1000?distance+" m":(distance/1000).toFixed(1)+" km"}</T>}</View>
  </Pressable>;

  return <Screen t={t}>
    {onBack&&<Pressable accessibilityRole="button" onPress={onBack} style={{flexDirection:"row",alignItems:"center",gap:7,paddingVertical:8,alignSelf:"flex-start"}}><AppIcon name="arrow-left" size={18} color={t.text}/><T t={t} bold>Back</T></Pressable>}
    <T t={t} size={11} bold color="#147d72">POLLING UNIT LOCATOR</T>
    <T t={t} size={28} bold>Find My Polling Unit</T>
    {saved&&!changing ? <Card t={t}>
      <T t={t} size={12} bold color="#147d72">YOUR SAVED POLLING UNIT</T>
      <T t={t} size={19} bold>{saved.name}</T>
      <T t={t} muted>{saved.code}</T>
      <View style={{height:1,backgroundColor:t.border,marginVertical:12}}/>
      <T t={t} size={12} muted>WARD</T>
      <T t={t} bold>{saved.ward}</T>
      <T t={t} size={12} muted style={{marginTop:8}}>LOCAL GOVERNMENT AREA</T>
      <T t={t} bold>{saved.lga}</T>
      <Pressable accessibilityRole="button" onPress={()=>{setChanging(true);setError("");}} style={{alignSelf:"flex-start",flexDirection:"row",alignItems:"center",gap:6,marginTop:18,paddingVertical:6}}>
        <T t={t} bold color="#147d72">Change unit</T>
        <AppIcon name="arrow-right" size={15} color="#147d72"/>
      </Pressable>
    </Card> : <>
      <T t={t} muted>Choose a polling unit to save it for use throughout PollEye. You can use GPS or search by unit, ward or LGA.</T>
      {!!error&&<Notice t={t} tone="error">{error}</Notice>}
      <Card t={t}>
        <View style={{flexDirection:"row",alignItems:"center",gap:10}}><AppIcon name="navigation" size={22} color="#147d72"/><View style={{flex:1}}><T t={t} bold>Find units near me</T><T t={t} size={12} muted>Location is used to calculate nearby units.</T></View></View>
        <Button t={t} title="Use my current location" busy={busy} onPress={()=>void locate()}/>
        {!locationAvailable()&&<Notice t={t} tone="warn">Native GPS requires the next APK rebuild. Manual search remains available in this version.</Notice>}
        {nearby&&<View style={{marginTop:12}}>
          <T t={t} bold>Nearby polling units ({nearby.count})</T>
          <T t={t} size={12} muted>GPS accuracy ±{Math.round(nearby.accuracy_m)} m · {nearby.mapped_count.toLocaleString()} of {nearby.total_count.toLocaleString()} units have mapped coordinates.</T>
          {nearby.units.length?nearby.units.map(u=>row(u,u.distance_m)):<Notice t={t} tone="warn">No mapped units were found within 500 metres. Try manual search.</Notice>}
          {nearby.limited&&<T t={t} size={12} muted>Showing the nearest 100 units.</T>}
        </View>}
      </Card>
      <Card t={t}>
        <T t={t} bold>Search manually</T>
        <Input t={t} value={query} onChangeText={setQuery} placeholder="Polling unit, code, ward or LGA"/>
        {loading?<ActivityIndicator color="#147d72" style={{marginTop:12}}/>:query.trim()?matches.length?matches.map(u=>row(u)):<T t={t} muted>No matching polling unit found.</T>:<T t={t} size={12} muted>{units.length.toLocaleString()} polling units available to search.</T>}
        {saving&&<T t={t} size={12} muted>Saving selected polling unit…</T>}
        {saved&&changing&&<Pressable onPress={()=>setChanging(false)} style={{alignSelf:"flex-start",marginTop:12}}><T t={t} bold color="#147d72">Cancel change</T></Pressable>}
      </Card>
    </>}
  </Screen>;
}
