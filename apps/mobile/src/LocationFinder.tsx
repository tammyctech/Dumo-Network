import { pretty } from "./names";
import { C, SHADOW } from "./brand";
import React, { useEffect, useMemo, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { ActivityIndicator, Linking, Modal, Pressable, ScrollView, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { AppIcon } from "./ui";
import { currentPosition, locationAvailable } from "./location";
import { Button, Card, Notice, Screen, T, theme } from "./ui";

type Unit = { id:number; code:string; name:string; lga:string; ward:string; ward_number?:number|null };
const POLLING_UNIT_KEY = "polleye.community.polling-unit.v1";
type Nearby = Unit & { distance_m:number; latitude:number; longitude:number };
type SearchResult = { units:Nearby[]; count:number; limited:boolean; accuracy_m:number; mapped_count:number; total_count:number };

export default function LocationFinder({api,dark,onBack,onSaved,onAgentSignIn}:{onAgentSignIn?:()=>void;api:string;dark:boolean;onBack?:()=>void;onSaved?:(unit:Unit)=>void}) {
  const t=theme(dark);
  const [units,setUnits]=useState<Unit[]>([]);
  const [nearby,setNearby]=useState<SearchResult|null>(null);
  const [showAll,setShowAll]=useState(false);
  const [selectedLga,setSelectedLga]=useState("");
  const [selectedWard,setSelectedWard]=useState("");
  const [busy,setBusy]=useState(false);
  const [saving,setSaving]=useState(false);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState("");
  const [selected,setSelected]=useState<Unit|null>(null);
  const [draftUnit,setDraftUnit]=useState<Unit|null>(null);
  const [saved,setSaved]=useState<Unit|null>(null);
  const [changing,setChanging]=useState(false);
  const [dropdown,setDropdown]=useState<{title:string;options:string[];value:string;onSelect:(value:string)=>void}|null>(null);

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

  const lgas=useMemo(()=>Array.from(new Set(units.map(u=>u.lga).filter(Boolean))).sort((a,b)=>a.localeCompare(b)),[units]);
  const wardNumber=(ward:string)=>{const record=units.find(u=>u.lga===selectedLga&&u.ward===ward&&u.ward_number!=null);if(record?.ward_number!=null)return String(record.ward_number);const match=ward.match(/\\b(?:ward\\s*)?(\\d{1,3})\\b/i);return match?match[1]:null;};
  const wards=useMemo(()=>Array.from(new Set(units.filter(u=>u.lga===selectedLga).map(u=>u.ward).filter(Boolean))).sort((a,b)=>{
    const rawA=wardNumber(a),rawB=wardNumber(b);
    const numberA=rawA===null?NaN:Number(rawA),numberB=rawB===null?NaN:Number(rawB);
    const hasA=Number.isFinite(numberA)&&numberA>0,hasB=Number.isFinite(numberB)&&numberB>0;
    if(hasA&&hasB)return numberA-numberB;
    if(hasA)return -1;
    if(hasB)return 1;
    return a.localeCompare(b);
  }),[units,selectedLga]);
  const manualUnits=useMemo(()=>units.filter(u=>u.lga===selectedLga&&u.ward===selectedWard),[units,selectedLga,selectedWard]);
  const locate=async()=>{
    setBusy(true);setError("");setNearby(null);setShowAll(false);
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
  const place=saved as Partial<Nearby>|null;
  const coordinates=Number.isFinite(place?.latitude)&&Number.isFinite(place?.longitude)?place?.latitude+","+place?.longitude:"";
  const row=(u:Unit,distance?:number)=>{
    const isDraft=draftUnit?.id===u.id;
    return <Pressable key={u.id} disabled={saving} onPress={()=>setDraftUnit(u)} accessibilityRole="button" accessibilityState={{selected:isDraft}} accessibilityLabel={pretty(u.name)+", "+u.code+(isDraft?", selected":"") } style={{padding:13,borderRadius:13,borderWidth:isDraft?2:1,borderColor:isDraft?t.green:t.border,backgroundColor:isDraft?t.greenSoft:t.card,marginTop:8,opacity:saving?0.65:1}}>
      <View style={{flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:8}}>
        <View style={{flex:1}}><T t={t} bold>{pretty(u.name)}</T><T t={t} size={12} muted>{u.code} · {pretty(u.ward)} · {u.lga}</T></View>
        <View style={{alignItems:"flex-end",gap:4}}>
          {distance!==undefined&&<T t={t} color={t.green} bold>{distance<1000?distance+" m":(distance/1000).toFixed(1)+" km"}</T>}
          {isDraft?<View style={{flexDirection:"row",alignItems:"center",gap:4}}><AppIcon name="check-circle" size={16} color={C.primary}/><T t={t} size={12} bold color={C.primary}>Selected</T></View>:<T t={t} size={11} muted>Tap to select</T>}
        </View>
      </View>
    </Pressable>;
  };

  return <Screen t={t}>
    {onBack&&<Pressable accessibilityRole="button" onPress={onBack} style={{flexDirection:"row",alignItems:"center",gap:7,paddingVertical:8,alignSelf:"flex-start"}}><AppIcon name="arrow-left" size={18} color={t.text}/><T t={t} bold>Back</T></Pressable>}
    {saved&&!changing ? <>
      <View style={{borderRadius:20,overflow:"hidden",borderWidth:1,borderColor:t.border,backgroundColor:t.card,...SHADOW}}>
        <View style={{backgroundColor:C.header,padding:18,gap:12}}>
          <View style={{flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:10}}>
            <View style={{width:44,height:44,borderRadius:14,backgroundColor:C.primary,alignItems:"center",justifyContent:"center"}}><Feather name="map-pin" size={21} color="#FFFFFF"/></View>
            <View style={{flexDirection:"row",alignItems:"center",gap:6,paddingHorizontal:11,minHeight:30,borderRadius:15,backgroundColor:"rgba(255,255,255,0.14)"}}><Feather name="check-circle" size={13} color="#6EE7B7"/><T t={t} size={12} bold color="#FFFFFF">Saved</T></View>
          </View>
          <View style={{gap:4}}>
            <T t={t} size={11} bold color="#A9B8D0" style={{letterSpacing:1.2}}>YOUR POLLING UNIT</T>
            <T t={t} size={19} bold color="#FFFFFF">{pretty(saved.name)}</T>
          </View>
          <View style={{alignSelf:"flex-start",paddingHorizontal:11,paddingVertical:5,borderRadius:8,borderWidth:1,borderColor:"rgba(255,255,255,0.25)"}}><T t={t} size={13} bold color="#FFFFFF" style={{letterSpacing:0.8}}>{saved.code}</T></View>
        </View>
        <View style={{paddingHorizontal:18}}>
          {([["flag","Ward",saved.ward],["map","Local Government Area",saved.lga],["globe","State","Rivers"]] as const).map(([icon,label,value],index)=><View key={label} style={{flexDirection:"row",alignItems:"center",gap:14,paddingVertical:14,borderTopWidth:index?1:0,borderTopColor:t.border}}>
            <View style={{width:38,height:38,borderRadius:12,backgroundColor:t.soft,alignItems:"center",justifyContent:"center"}}><Feather name={icon} size={17} color={C.primary}/></View>
            <View style={{flex:1}}><T t={t} size={12} muted>{label}</T><T t={t} size={15} bold>{pretty(value)}</T></View>
          </View>)}
        </View>
        <View style={{padding:18,paddingTop:6,gap:10}}>
          {/* Directions are offered only when the unit's mapped position is known. */}
          {coordinates&&<Pressable accessibilityRole="link" onPress={()=>void Linking.openURL("https://www.google.com/maps/dir/?api=1&destination="+coordinates)} style={{minHeight:50,borderRadius:13,backgroundColor:C.primary,flexDirection:"row",alignItems:"center",justifyContent:"center",gap:8}}><Feather name="navigation" size={17} color="#FFFFFF"/><T t={t} bold color="#FFFFFF">Get Directions</T></Pressable>}
          <Pressable accessibilityRole="button" onPress={()=>{setChanging(true);setError("");}} style={{minHeight:50,borderRadius:13,borderWidth:1.5,borderColor:C.primary,flexDirection:"row",alignItems:"center",justifyContent:"center",gap:8}}><Feather name="repeat" size={16} color={C.primary}/><T t={t} bold color={C.primary}>Change Unit</T></Pressable>
        </View>
      </View>
      <View style={{flexDirection:"row",gap:10,paddingHorizontal:4,marginTop:14}}><Feather name="info" size={15} color={t.muted} style={{marginTop:2}}/><T t={t} size={12} muted style={{flex:1}}>PollEye uses this unit for Community, Submit Result and Report.</T></View>
    </> : <>
      <T t={t} muted>Choose a polling unit to save it for use throughout PollEye. You can use GPS or search by unit, ward or LGA.</T>
      {!!error&&<Notice t={t} tone="error">{error}</Notice>}
      <Card t={t}>
        <View style={{flexDirection:"row",alignItems:"center",gap:10}}><AppIcon name="navigation" size={22} color={C.primary}/><View style={{flex:1}}><T t={t} bold>Find Units Near Me</T><T t={t} size={12} muted>Location is used to calculate nearby units.</T></View></View>
        <Button t={t} title="Use My Current Location" busy={busy} onPress={()=>void locate()}/>
        {!locationAvailable()&&<Notice t={t} tone="warn">Native GPS requires the next APK rebuild. Manual search remains available in this version.</Notice>}
        {nearby&&<View style={{marginTop:12}}>
          <T t={t} bold>Nearby polling units ({nearby.count})</T>
          <T t={t} size={12} muted>GPS accuracy ±{Math.round(nearby.accuracy_m)} m · {nearby.mapped_count.toLocaleString()} of {nearby.total_count.toLocaleString()} units have mapped coordinates.</T>
          {nearby.units.length?nearby.units.slice(0,showAll?nearby.units.length:7).map(u=>row(u,u.distance_m)):<Notice t={t} tone="warn">No mapped units were found within 500 metres. Try manual search.</Notice>}
          {nearby.units.length>7&&<Pressable accessibilityRole="button" accessibilityState={{expanded:showAll}} onPress={()=>setShowAll(value=>!value)} style={{minHeight:46,marginTop:8,borderRadius:11,borderWidth:1,borderColor:t.border,flexDirection:"row",alignItems:"center",justifyContent:"center",gap:7}}>
            <T t={t} bold color={t.green}>{showAll?"Show Less":"See More ("+(nearby.units.length-7)+")"}</T><AppIcon name={showAll?"chevron-up":"chevron-down"} size={17} color={t.green}/>
          </Pressable>}
          {showAll&&nearby.limited&&<T t={t} size={12} muted>Showing the nearest 100 units.</T>}

        </View>}
      </Card>
      <Card t={t}>
        <T t={t} bold>Choose Manually</T>
        <T t={t} size={12} muted>Select your LGA, then your ward, then your polling unit.</T>
        {loading?<ActivityIndicator color={C.primary} style={{marginTop:12}}/>:<><T t={t} size={12} bold color={C.primary} style={{marginTop:12}}>STEP 1 · SELECT LGA</T>
          <Pressable accessibilityRole="button" onPress={()=>setDropdown({title:"Select LGA",options:lgas,value:selectedLga,onSelect:value=>{setSelectedLga(value);setSelectedWard("");setDraftUnit(null);}})} style={{padding:14,borderRadius:11,borderWidth:1,borderColor:t.border,backgroundColor:t.card,marginTop:7,flexDirection:"row",alignItems:"center",justifyContent:"space-between"}}><T t={t} bold color={selectedLga?t.text:t.muted}>{selectedLga||"Choose a Local Government Area"}</T><AppIcon name="chevron-down" size={18} color={t.text}/></Pressable>
          {!!selectedLga&&<><View style={{height:1,backgroundColor:t.border,marginVertical:14}}/><T t={t} size={12} bold color={C.primary}>STEP 2 · SELECT WARD</T>
            <Pressable accessibilityRole="button" onPress={()=>setDropdown({title:"Select Ward",options:wards,value:selectedWard,onSelect:value=>{setSelectedWard(value);setDraftUnit(null);}})} style={{padding:14,borderRadius:11,borderWidth:1,borderColor:t.border,backgroundColor:t.card,marginTop:7,flexDirection:"row",alignItems:"center",justifyContent:"space-between"}}><T t={t} bold color={selectedWard?t.text:t.muted}>{pretty(selectedWard)||"Choose a Ward"}</T><AppIcon name="chevron-down" size={18} color={t.text}/></Pressable>
            {!!selectedWard&&<T t={t} size={12} muted style={{marginTop:6}}>{wardNumber(selectedWard)?"Ward "+wardNumber(selectedWard):"Ward"}</T>}
          </>}
          {!!selectedWard&&<><View style={{height:1,backgroundColor:t.border,marginVertical:14}}/><T t={t} size={12} bold color={C.primary}>STEP 3 · SELECT POLLING UNIT</T>
            <Pressable accessibilityRole="button" onPress={()=>setDropdown({title:"Select Polling Unit",options:manualUnits.map(u=>u.name+" · "+u.code),value:draftUnit?draftUnit.name+" · "+draftUnit.code:"",onSelect:value=>{const unit=manualUnits.find(u=>u.name+" · "+u.code===value);if(unit)setDraftUnit(unit);}})} style={{padding:14,borderRadius:11,borderWidth:1,borderColor:t.border,backgroundColor:t.card,marginTop:7,flexDirection:"row",alignItems:"center",justifyContent:"space-between",opacity:saving?0.6:1}}><View style={{flex:1}}>{draftUnit?<><T t={t} bold>{pretty(draftUnit.name)}</T><T t={t} size={12} muted>{draftUnit.code}</T></>:<T t={t} color={t.muted}>Choose a Polling Unit</T>}</View><AppIcon name="chevron-down" size={18} color={t.text}/></Pressable>
            {!manualUnits.length&&<T t={t} muted>No polling units are listed for this ward.</T>}
          </>}

          {saving&&<T t={t} size={12} muted>Saving selected polling unit…</T>}
        </>}
        <Modal transparent visible={!!dropdown} animationType="slide" statusBarTranslucent onRequestClose={()=>setDropdown(null)}>
          <Pressable onPress={()=>setDropdown(null)} style={{flex:1,backgroundColor:"rgba(0,0,0,0.45)",justifyContent:"flex-end"}}>
            <Pressable onPress={()=>{}} style={{backgroundColor:t.card,borderTopLeftRadius:20,borderTopRightRadius:20,padding:16,height:"50%",width:"100%"}}>
              <View style={{width:40,height:4,borderRadius:3,backgroundColor:t.border,alignSelf:"center",marginBottom:14}}/><T t={t} bold size={18}>{dropdown?.title}</T>
              <ScrollView style={{marginTop:10}}>
                {dropdown?.options.map(option=><Pressable key={option} onPress={()=>{dropdown.onSelect(option);setDropdown(null);}} style={{paddingVertical:13,borderBottomWidth:1,borderBottomColor:t.border}}>
                  <>{dropdown.title==="Select Polling Unit"?<><T t={t} bold>{pretty(option.split(" · ")[0])}</T><T t={t} size={12} muted>{option.split(" · ").slice(1).join(" · ")}</T></>:dropdown.title==="Select Ward"?<><T t={t} bold color={dropdown.value===option?C.primary:t.text}>{pretty(option)}</T><T t={t} size={12} muted>{wardNumber(option)?"Ward "+wardNumber(option):"Ward"}</T></>:<T t={t} bold color={dropdown.value===option?C.primary:t.text}>{option}</T>}</>
                </Pressable>)}
                {!dropdown?.options.length&&<T t={t} muted style={{paddingVertical:14}}>No options available.</T>}
              </ScrollView>
            </Pressable>
          </Pressable>
        </Modal>
        {saved&&changing&&<Pressable onPress={()=>setChanging(false)} style={{alignSelf:"flex-start",marginTop:12}}><T t={t} bold color={C.primary}>Cancel Change</T></Pressable>}
      </Card>
      {draftUnit&&<View style={{marginTop:16,padding:14,borderRadius:12,borderWidth:1,borderColor:t.green,backgroundColor:t.greenSoft}}>
        <T t={t} size={12} bold color={C.primary}>VERIFY YOUR POLLING UNIT</T>
        <T t={t} size={18} bold style={{marginTop:6}}>{draftUnit.name}</T>
        <T t={t} size={12} muted>Polling unit code</T>
        <T t={t} bold>{draftUnit.code}</T>
        <T t={t} size={12} muted style={{marginTop:8}}>Ward</T>
        <T t={t} bold>{draftUnit.ward}</T>
        <T t={t} size={12} muted style={{marginTop:8}}>Local Government Area</T>
        <T t={t} bold>{draftUnit.lga}</T>
        <Button t={t} title="Save Polling Unit" busy={saving} onPress={()=>void save(draftUnit)}/>
      </View>}
    </>}
    {onAgentSignIn&&<Pressable accessibilityRole="button" accessibilityLabel="Agent Sign In" onPress={onAgentSignIn} style={({pressed})=>[{flexDirection:"row",alignItems:"center",gap:14,padding:14,marginTop:18,borderRadius:16,borderWidth:1,borderColor:t.border,backgroundColor:t.card},pressed&&{opacity:0.7}]}>
      <View style={{width:40,height:40,borderRadius:12,backgroundColor:t.soft,alignItems:"center",justifyContent:"center"}}><Feather name="lock" size={18} color={C.primary}/></View>
      <View style={{flex:1}}><T t={t} size={15} bold>Agent Sign In</T><T t={t} size={12} muted>For registered election agents</T></View>
      <Feather name="chevron-right" size={20} color={t.muted}/>
    </Pressable>}
  </Screen>;
}
