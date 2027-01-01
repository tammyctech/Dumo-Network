import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { onPushTap, registerForPush } from "./src/push";
import { useFonts, Roboto_400Regular, Roboto_700Bold } from "@expo-google-fonts/roboto";
import { ActivityIndicator, Alert, Animated, AppState, BackHandler, LayoutAnimation, Platform, Image, Modal, Pressable, Share, SafeAreaView, ScrollView, StatusBar, StyleSheet, UIManager, View } from "react-native";
import { Text, TextInput } from "./src/text";
import * as ImagePicker from "expo-image-picker";
import { Feather } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { AppIcon } from "./src/ui";
import * as Updates from "expo-updates";
import SignIn from "./src/SignIn";
import AgentProfile from "./src/AgentProfile";
import GeographyScreens, { type Place } from "./src/Geography";
import SubmitResult from "./src/SubmitResult";
import Home from "./src/Home";
import Community from "./src/Community";
import LocationFinder from "./src/LocationFinder";
import { GOVERNORSHIP_candidates, PRESIDENTIAL_candidates } from "../../frontend/src/constants/electionCandidates";
import { PARTY_COLORS } from "../../frontend/src/constants/partyColors";
import { partyLogoUrls } from "./src/partyLogoUrls";

const API = process.env.EXPO_PUBLIC_API_URL || "https://dumo-network.vercel.app";
type PartyTotal = { party: string; votes: number };
type LgaResult = { lga: string; total_polling_units: number; submitted_polling_units: number; coverage_percent: number | null; latest_submission_at?: string | null; party_totals?: PartyTotal[] };
type RecentUpdate = { id: number; submitted_at: string; lga: string; ward: string; polling_unit_name: string; polling_unit_code: string; leading_party: PartyTotal | null; party_totals?: PartyTotal[]; is_flagged: boolean; verification_status?: string };
type Overview = { election: { id: number; name: string; election_date: string } | null; total_polling_units: number; submitted_polling_units: number; submission_coverage_percent: number | null; party_totals: PartyTotal[]; lga_results: LgaResult[]; updates: RecentUpdate[]; last_updated: string | null };
type Tab = "Home" | "Community" | "Results" | "Locate" | "Submit" | "Report" | "Account";
const parseElectionDate=(value?:string|null)=>{if(!value)return null;const match=/^(\\d{4})-(\\d{2})-(\\d{2})$/.exec(value.trim());const date=match?new Date(Number(match[1]),Number(match[2])-1,Number(match[3])):new Date(value);return Number.isFinite(date.getTime())?date:null;};
const NAV: {key:Tab;icon:keyof typeof Feather.glyphMap}[] = [{key:"Home",icon:"home"},{key:"Results",icon:"bar-chart-2"},{key:"Submit",icon:"plus"},{key:"Report",icon:"flag"},{key:"Community",icon:"users"}];
const fmt = (n:number) => n.toLocaleString("en-NG");
const palette = ["#008751","#315f9c","#c17a35","#8055a6","#b34c58","#547d91"];
const colorFor = (name:string) => palette[[...name].reduce((a,c)=>a+c.charCodeAt(0),0)%palette.length];

export default function App() {
  const [fontsLoaded] = useFonts({ Roboto: Roboto_400Regular, RobotoBold: Roboto_700Bold });
  useEffect(()=>{if(Platform.OS==="android")UIManager.setLayoutAnimationEnabledExperimental?.(true);},[]);
  const [tab,setTab] = useState<Tab>("Home");
  const [firstRun,setFirstRun] = useState(true);
  const [onboardingReady,setOnboardingReady] = useState(false);
  const [onboardingStep,setOnboardingStep] = useState<"choice"|"locate">("choice");
  useEffect(()=>{let active=true;AsyncStorage.getItem("polleye.community.polling-unit.v1").then(raw=>{let valid=false;try{const u=raw?JSON.parse(raw):null;valid=!!u&&Number.isFinite(Number(u.id))&&!!u.code&&!!u.name&&!!u.lga&&!!u.ward;}catch{}if(active)setFirstRun(!valid);}).catch(()=>{if(active)setFirstRun(true);}).finally(()=>{if(active)setOnboardingReady(true);});return()=>{active=false;};},[]);
  const [previousTab,setPreviousTab] = useState<Tab>("Home");
  const navigateTab = (next:Tab) => { if(next!==tab)setPreviousTab(tab); setTab(next); };
  const [darkMode,setDarkMode] = useState(false);
  const [notificationsOpen,setNotificationsOpen] = useState(false);
  const [data,setData] = useState<Overview|null>(null);
  const [loading,setLoading] = useState(true);
  const [refreshing,setRefreshing] = useState(false);
  const [error,setError] = useState("");
  const [query,setQuery] = useState("");
  const [resultsLga,setResultsLga] = useState("");
  const [signingIn,setSigningIn] = useState(false);
  const [workspace,setWorkspace] = useState(false);
  const [agentToken,setAgentToken] = useState<string|null>(null);
  const [chatOpen,setChatOpen] = useState(false);
  const [place,setPlace] = useState<Place|null>(null);
  const openWorkspace = async (session?: { access_token?: string }) => {
    setSigningIn(false);
    setWorkspace(false);
    setAgentToken(session?.access_token || null);
    if (session?.access_token) {
      try {
        const response = await fetch(API + "/api/agent/assignments", { headers: { Authorization: "Bearer " + session.access_token, Accept: "application/json" } });
        if (!response.ok) throw new Error("Could not load your assigned polling units.");
        const payload = await response.json();
        const units = [...new Map((payload.assignments || []).map((item: any) => [item.polling_unit?.id, item.polling_unit]).filter((entry: any) => entry[0] && entry[1])).values()];
        if (units.length) {
          await AsyncStorage.setItem("polleye.agent.assigned-units.v1", JSON.stringify(units));
          await AsyncStorage.setItem("polleye.community.polling-unit.v1", JSON.stringify(units[0]));
        } else {
          await AsyncStorage.removeItem("polleye.agent.assigned-units.v1");
        }
      } catch (error) {
        Alert.alert("Assignments unavailable", error instanceof Error ? error.message : "Please try again.");
        setSigningIn(true);
        return;
      }
    }
    setFirstRun(false);
    setTab("Home");
    setWorkspace(false);
  };
  const closeAccount = () => { setSigningIn(false); setWorkspace(false); setAgentToken(null); };
  // Already signed in goes straight to the dashboard; otherwise show the app's sign-in screen.
  const openAccount = async () => {
    if (agentToken) { setSigningIn(false); setWorkspace(true); return; }
    try {
      const renewed = await fetch(API+"/api/auth/refresh",{method:"POST",credentials:"include",headers:{"Content-Type":"application/json"}});
      if(renewed.ok){const session=await renewed.json();await openWorkspace(session);setWorkspace(true);return;}
      const response = await fetch(API+"/api/auth/me",{credentials:"include"});
      if(response.ok){setSigningIn(true);return;}
    } catch {}
    setWorkspace(false); setSigningIn(true);
  };
  useEffect(()=>{
    if(!signingIn)return;
    const back = BackHandler.addEventListener("hardwareBackPress",()=>{closeAccount();return true;});
    return ()=>back.remove();
  },[signingIn]);
  // Register app users for Community membership from their saved polling-unit selection,
  // including agents whose assigned unit is saved during sign-in.
  useEffect(()=>{
    let active=true;
    const register=async()=>{
      try{
        let device=await AsyncStorage.getItem("polleye.community.device-id.v1");
        if(!device){device="guest-"+Date.now().toString(36)+"-"+Math.random().toString(36).slice(2,12);await AsyncStorage.setItem("polleye.community.device-id.v1",device);}
        const raw=await AsyncStorage.getItem("polleye.community.polling-unit.v1");
        let unitId:number|undefined;
        try{const unit=raw?JSON.parse(raw):null;if(unit&&Number.isFinite(Number(unit.id)))unitId=Number(unit.id);}catch{}
        if(!active)return;
        const params=new URLSearchParams({device_id:device,...(unitId?{polling_unit_id:String(unitId)}:{})});
        await fetch(API+"/api/community/presence?"+params.toString(),{method:"POST"});
      }catch{/* Membership refresh retries on the next interval. */}
    };
    void register();
    const timer=setInterval(()=>void register(),30000);
    const subscription=AppState.addEventListener("change",state=>{if(state==="active")void register();});
    return()=>{active=false;clearInterval(timer);subscription.remove();};
  },[]);
  const [inAppNotifications,setInAppNotifications] = useState<Array<{id:number;title:string;body:string;kind:string;url:string;created_at:string;is_read:boolean}>>([]);
  const [unreadNotifications,setUnreadNotifications] = useState(0);
  const [updateAvailable,setUpdateAvailable] = useState(false);
  const [updateBusy,setUpdateBusy] = useState(false);
  const load = useCallback(async () => {
    try { const response = await fetch(API+"/api/public/election-overview",{headers:{Accept:"application/json"}}); if(!response.ok) throw new Error("Live figures are temporarily unavailable."); const next = await response.json() as Overview; setData(next); setError(""); }
    catch(e){setError(e instanceof Error?e.message:"Could not connect to PollEye.");}
    finally{setLoading(false);}
  },[]);
  const refreshHome = useCallback(async () => { setRefreshing(true); try { await load(); } finally { setRefreshing(false); } },[load]);
  useEffect(()=>{void load();const timer=setInterval(()=>void load(),60000);return()=>clearInterval(timer);},[load]);
  useEffect(()=>{
    let active=true;
    let checking=false;
    const check=async()=>{
      if(!active||checking||!Updates.isEnabled)return;
      checking=true;
      try{const result=await Updates.checkForUpdateAsync();if(active&&result.isAvailable)setUpdateAvailable(true);}catch{}
      finally{checking=false;}
    };
    void check();
    const subscription=AppState.addEventListener("change",state=>{if(state==="active")void check();});
    const timer=setInterval(()=>void check(),6*60*60*1000);
    return()=>{active=false;subscription.remove();clearInterval(timer);};
  },[]);
  const refreshInAppNotifications=useCallback(async()=>{
    try{
      let device=await AsyncStorage.getItem("polleye.community.device-id.v1");
      if(!device){device="guest-"+Date.now().toString(36)+"-"+Math.random().toString(36).slice(2,12);await AsyncStorage.setItem("polleye.community.device-id.v1",device);}
      const raw=await AsyncStorage.getItem("polleye.community.polling-unit.v1");
      let unitId:number|undefined;
      try{const unit=raw?JSON.parse(raw):null;if(unit&&Number.isFinite(Number(unit.id)))unitId=Number(unit.id);}catch{}
      void registerForPush(API,device,unitId);
      const params=new URLSearchParams({device_id:device,...(unitId?{polling_unit_id:String(unitId)}:{})});
      const response=await fetch(API+"/api/notifications?"+params.toString(),{headers:{Accept:"application/json"}});
      if(!response.ok)return;
      const data=await response.json();
      setInAppNotifications(Array.isArray(data.notifications)?data.notifications:[]);
      setUnreadNotifications(Number(data.unread_count)||0);
    }catch{/* Keep the last successful notification list visible during network interruptions. */}
  },[]);
  useEffect(()=>{
    void refreshInAppNotifications();
    const timer=setInterval(()=>void refreshInAppNotifications(),30000);
    const subscription=AppState.addEventListener("change",state=>{if(state==="active")void refreshInAppNotifications();});
    return()=>{clearInterval(timer);subscription.remove();};
  },[refreshInAppNotifications]);
  useEffect(()=>onPushTap(()=>setNotificationsOpen(true)),[]);
  const markNotificationsRead=async()=>{
    const unread=inAppNotifications.filter(item=>!item.is_read).map(item=>item.id);
    if(!unread.length)return;
    try{
      const device=await AsyncStorage.getItem("polleye.community.device-id.v1");
      if(!device)return;
      await fetch(API+"/api/notifications/read",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({device_id:device,notification_ids:unread})});
      setInAppNotifications(items=>items.map(item=>({...item,is_read:true})));
      setUnreadNotifications(0);
    }catch{/* A later refresh will retry the read-state update. */}
  };
  const installUpdate=async()=>{
    setUpdateBusy(true);
    try{await Updates.fetchUpdateAsync();await Updates.reloadAsync();}
    catch{Alert.alert("Update unavailable","PollEye could not install the update right now. Please try again later.");}
    finally{setUpdateBusy(false);}
  };
  const parties = useMemo(()=>{
    const totals = new Map((data?.party_totals??[]).map(item=>[item.party.trim().toUpperCase(),item.votes]));
    const codes = new Set([...Object.keys(PARTY_COLORS),...totals.keys()]);
    return [...codes].map(party=>({party,votes:totals.get(party)??0}))
      .sort((a,b)=>b.votes-a.votes||a.party.localeCompare(b.party));
  },[data]);
  const partyOrderKey = parties.map(item=>item.party+":"+item.votes).join("|");
  useEffect(()=>{
    if(tab==="Results") LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
  },[tab,partyOrderKey]);
  useEffect(()=>{
    if(tab!=="Results")return;
    void load();
    const timer=setInterval(()=>void load(),10000);
    return()=>clearInterval(timer);
  },[tab,load]);
  const totalVotes = parties.reduce((sum,p)=>sum+p.votes,0);
  const candidateRoster = data?.election?.name.toLowerCase().includes("president") ? PRESIDENTIAL_candidates : GOVERNORSHIP_candidates;
  const leadingCandidate = parties[0] ? candidateRoster.find(([,party])=>party===parties[0].party)?.[0] : undefined;
  const lgas = useMemo(()=>[...(data?.lga_results??[])].filter(x=>x.lga.toLowerCase().includes(query.toLowerCase())).sort((a,b)=>{const at=a.latest_submission_at?new Date(a.latest_submission_at).getTime():0;const bt=b.latest_submission_at?new Date(b.latest_submission_at).getTime():0;return bt-at||b.submitted_polling_units-a.submitted_polling_units;}),[data,query]);
  // Back climbs one level at a time: unit, ward, LGA, then the state page.
  const goBackPlace=()=>setPlace(!place?null:place.unitId?{lga:place.lga,wardId:place.wardId}:place.wardId?{lga:place.lga}:null);

  if (!fontsLoaded || !onboardingReady) return null;

  return <SafeAreaView style={[s.safe,darkMode&&s.darkSafe]}><StatusBar barStyle={darkMode?"light-content":"dark-content"} backgroundColor="transparent" translucent/>{!workspace&&!firstRun&&tab==="Home"&&!signingIn&&!place&&<><StatusBar barStyle="light-content" backgroundColor="#132440"/><View style={{height:StatusBar.currentHeight??20,backgroundColor:"#132440"}}/></>}
    <View style={[s.body,darkMode&&s.darkBody,(workspace||signingIn)&&{paddingTop:StatusBar.currentHeight??20}]}>
      {!workspace&&!signingIn&&!chatOpen&&(place||tab!=="Home")&&<View style={[s.pageHeader,{paddingTop:(StatusBar.currentHeight??20)+10},darkMode&&s.darkPageHeader]}><Pressable accessibilityRole="button" accessibilityLabel="Go back" onPress={()=>{if(place)goBackPlace();else navigateTab(previousTab===tab?"Home":previousTab);}} hitSlop={8} style={({pressed})=>[s.pageBack,darkMode&&s.pageBackDark,pressed&&{opacity:0.6}]}><Feather name="arrow-left" size={21} color={darkMode?"#edf3fa":"#132440"}/></Pressable><Text style={[s.pageHeaderTitle,tab==="Report"&&s.reportHeaderTitle,darkMode&&s.darkText]}>{place?(place.unitId?"Unit results":place.wardId?"Ward results":place.lga+" results"):tab==="Results"?"Election Result":tab==="Locate"?"Find My Polling Unit":tab==="Submit"?"Submit Result":tab==="Report"?"Report a problem":tab}</Text><Pressable accessibilityRole="button" accessibilityLabel="Account" onPress={()=>void openAccount()} style={[s.roundHeader,darkMode&&{backgroundColor:"#172235",borderColor:"#29384d"}]}><Feather name="user" size={20} color={darkMode?"#edf3fa":"#12233d"}/></Pressable><View style={s.headerAccent}/></View>}
      {workspace?<AgentProfile api={API} dark={darkMode} token={agentToken} onBack={()=>{setWorkspace(false);setSigningIn(false)}} onSignOut={()=>{setWorkspace(false);setAgentToken(null);setSigningIn(true)}}/>:<>
      {signingIn?<SignIn api={API} dark={darkMode} onSignedIn={openWorkspace}/>:firstRun?(onboardingStep==="choice"?<FirstRunChoice dark={darkMode} onFind={()=>setOnboardingStep("locate")} onAgent={()=>setSigningIn(true)}/>:<LocationFinder api={API} dark={darkMode} onBack={()=>setOnboardingStep("choice")} onSaved={()=>{setFirstRun(false);setOnboardingStep("choice");setTab("Home");}}/>):<>
      {place?<GeographyScreens api={API} dark={darkMode} electionId={data?.election?.id} electionName={data?.election?.name} place={place} onChange={setPlace} onBack={goBackPlace}/>:<>
      {tab==="Home"&&<Home header={<View style={[s.topbar,{paddingTop:12}]}><Image source={require("./assets/polleye-header.png")} style={s.headerLogo} resizeMode="contain"/><View style={{flex:1}}/><Pressable accessibilityRole="button" accessibilityLabel="Account" onPress={()=>void openAccount()} hitSlop={4} style={({pressed})=>[s.roundHeader,pressed&&s.roundHeaderPressed]}><Feather name="user" size={18} color="#ffffff"/></Pressable><Pressable accessibilityLabel={darkMode?"Switch to light mode":"Switch to dark mode"} onPress={()=>setDarkMode(v=>!v)} hitSlop={4} style={({pressed})=>[s.roundHeader,pressed&&s.roundHeaderPressed]}><Feather name={darkMode?"sun":"moon"} size={18} color="#ffffff"/></Pressable><Pressable accessibilityLabel="Notifications" onPress={()=>{setNotificationsOpen(true);void markNotificationsRead();}} hitSlop={4} style={({pressed})=>[s.roundHeader,pressed&&s.roundHeaderPressed]}><Feather name="bell" size={18} color="#ffffff"/>{(updateAvailable||unreadNotifications>0)&&<View style={s.notificationDot}/>}</Pressable></View>} api={API} dark={darkMode} data={data} loading={loading} error={error} refreshing={refreshing} onRefresh={()=>void refreshHome()} onRetry={()=>void load()} onSubmit={()=>navigateTab("Submit")} onReport={()=>navigateTab("Report")} onResults={()=>navigateTab("Results")} onScope={scope=>{if(scope==="state"){setPlace(null);setTab("Results");return;}void (async()=>{try{const raw=await (await import("@react-native-async-storage/async-storage")).default.getItem("polleye.community.polling-unit.v1");if(!raw){setPlace(null);navigateTab("Locate");return;}const selected=JSON.parse(raw) as {id:number;lga:string;ward:string};if(!selected||!selected.lga||!selected.ward||!selected.id){setPlace(null);navigateTab("Locate");return;}const r=await fetch(API+"/api/public/lga-geography?"+new URLSearchParams({lga:selected.lga,...(data?.election?.id?{election_id:String(data.election.id)}:{})}));if(!r.ok)throw new Error("Could not load your selected area.");const geo=await r.json();const wards=Array.isArray(geo.wards)?geo.wards:[];const normalize=(value:any)=>String(value??"").trim().toLowerCase().replace(/[^a-z0-9]/g,"");const ward=wards.find((w:any)=>normalize(w.name)===normalize(selected.ward));if(scope==="unit"){const code=normalize((selected as any).code);const inWard=ward?.units?.find((u:any)=>code&&normalize(u.code)===code)||ward?.units?.find((u:any)=>Number(u.id)===Number(selected.id));const match=inWard?{ward,unit:inWard}:wards.reduce((found:any,w:any)=>found||({unit:w.units?.find((u:any)=>code&&normalize(u.code)===code),ward:w}),null);if(!match?.unit||!match.ward)throw new Error("Your saved polling unit could not be matched to the current ward register. Please select your polling unit again.");setPlace({lga:selected.lga,wardId:match.ward.id,unitId:match.unit.id});return;}if(!ward)throw new Error("Your selected ward could not be found.");setPlace({lga:selected.lga,wardId:ward.id});}catch(e){setPlace(null);navigateTab("Locate");}})();}} onOpenLga={lga=>{setResultsLga(lga);setQuery("");navigateTab("Results");}} onLocate={()=>navigateTab("Locate")}/>}
      {tab==="Community"&&<Community api={API} dark={darkMode} token={agentToken} onRoom={setChatOpen}/>}
      {tab==="Results"&&<MobileResults api={API} dark={darkMode} data={data} loading={loading} error={error} parties={parties} candidateRoster={candidateRoster} lgas={lgas} query={query} setQuery={setQuery} initialLga={resultsLga} onRetry={()=>void load()}/>}\n      {tab==="Submit"&&<SubmitResult api={API} dark={darkMode} onLocate={()=>navigateTab("Locate")}/>}
      {tab==="Locate"&&<LocationFinder api={API} dark={darkMode}/>}
      {tab==="Report"&&<ReportScreen dark={darkMode} onLocate={()=>navigateTab("Locate")}/>}
      </>}
      </>}
      {!chatOpen&&!firstRun&&<View style={[s.nav,darkMode&&s.darkNav]}>{NAV.map(item=>{const active=(signingIn?"Account":tab)===item.key;return <Pressable key={item.key} accessibilityRole="button" accessibilityLabel={item.key==="Submit"?"Submit Result":item.key} accessibilityState={{selected:active}} onPress={()=>{setSigningIn(false);setPlace(null);navigateTab(item.key)}} style={[s.navItem,item.key==="Submit"&&s.navSubmitItem]}>{item.key==="Submit"?<View style={s.navSubmitCircle}><Feather name="plus" size={25} color="#FFFFFF"/></View>:<Feather name={item.icon} size={21} color={item.key==="Report"?"#B4303E":active?"#127267":"#8490a1"}/>}<Text style={[s.navLabel,active&&s.navActive,darkMode&&s.darkNavLabel,item.key==="Report"&&{color:"#B4303E"},item.key==="Submit"&&{color:"#127267"}]}>{item.key}</Text></Pressable>})}</View>}
      </>}
    </View>
    <Modal visible={notificationsOpen} transparent animationType="slide" onRequestClose={()=>setNotificationsOpen(false)}><View style={s.notificationShade}><View style={[s.notificationSheet,darkMode&&s.darkCard]}><View style={s.notificationHead}><Text style={[s.sectionTitle,darkMode&&s.darkText]}>Notifications</Text><Pressable accessibilityLabel="Close notifications" onPress={()=>setNotificationsOpen(false)}><AppIcon name="x" size={22} color={darkMode?"#e5edf6":"#12233d"}/></Pressable></View>{updateAvailable&&<Pressable onPress={()=>setNotificationsOpen(false)} style={s.notificationItem}><AppIcon name="download-cloud" size={20} color="#008751"/><View style={{flex:1}}><Text style={[s.partyName,darkMode&&s.darkText]}>PollEye update available</Text><Text style={s.muted}>A new version is ready to install.</Text></View><AppIcon name="chevron-right" color="#8290a3"/></Pressable>}{inAppNotifications.length?inAppNotifications.map(item=><View key={item.id} style={[s.notificationItem,{borderTopWidth:1,borderTopColor:darkMode?"#29384d":"#e8edf2"}]}><AppIcon name={item.kind==="result"?"file-text":item.kind==="community"?"users":"bell"} size={20} color="#008751"/><View style={{flex:1,gap:3}}><Text style={[s.partyName,darkMode&&s.darkText]}>{item.title}</Text><Text style={s.muted}>{item.body}</Text><Text style={s.muted}>{new Date(item.created_at).toLocaleString("en-NG")}</Text></View>{!item.is_read&&<View style={{width:8,height:8,borderRadius:4,backgroundColor:"#008751"}}/>}</View>):!updateAvailable?<View style={s.notificationEmpty}><AppIcon name="bell-off" size={25} color="#8290a3"/><Text style={[s.partyName,darkMode&&s.darkText]}>You’re all caught up</Text><Text style={s.muted}>New app notices will appear here.</Text></View>:null}<Pressable onPress={()=>setNotificationsOpen(false)} style={s.secondaryButton}><Text style={s.secondaryText}>Close</Text></Pressable></View></View></Modal>
    <Modal visible={updateAvailable} transparent animationType="fade" onRequestClose={()=>setUpdateAvailable(false)}>
      <View style={s.updateShade}>
        <View style={[s.updateCard,darkMode&&s.darkCard]}>
          <View style={s.updateIcon}><AppIcon name="download-cloud" size={25} color="#008751"/></View>
          <Text style={[s.updateTitle,darkMode&&s.darkText]}>Update available</Text>
          <Text style={s.updateCopy}>A newer version of PollEye is ready. Update now to get the latest improvements and fixes.</Text>
          <Pressable disabled={updateBusy} onPress={()=>void installUpdate()} style={s.updatePrimary}>
            {updateBusy?<ActivityIndicator color="#000000"/>:<Text style={s.updatePrimaryText}>Update now</Text>}
          </Pressable>
          <Pressable disabled={updateBusy} onPress={()=>setUpdateAvailable(false)} style={s.updateLater}><Text style={s.updateLaterText}>Later</Text></Pressable>
        </View>
      </View>
    </Modal>
  </SafeAreaView>;
}

type MobileCandidate = readonly [string,string,string];
function MobileResults({api,dark,data,loading,error,parties,candidateRoster,lgas,query,setQuery,initialLga,onRetry}:{
 api:string;dark:boolean;data:Overview|null;loading:boolean;error:string;
 parties:{party:string;votes:number}[];candidateRoster:readonly MobileCandidate[];
 lgas:LgaResult[];query:string;setQuery:(value:string)=>void;initialLga:string;onRetry:()=>void;

}){
 const [view,setView]=useState<"results"|"analysis">("results");
 const [scope,setScope]=useState<"state"|"lga"|"ward"|"unit">("state");
 const [geo,setGeo]=useState<any>(null);
 const [scopeLoading,setScopeLoading]=useState(false);
 const [scopeError,setScopeError]=useState("");
 const [viewUnit,setViewUnit]=useState<any>(null);
 const partyScrollY=useRef(new Animated.Value(0)).current;
 const [selectedLga,setSelectedLga]=useState("");
 useEffect(()=>{if(initialLga){setSelectedLga(initialLga);setSelectedWardId("");setSelectedUnitId("");setScope("lga");setView("results");}},[initialLga]);
 const [selectedWardId,setSelectedWardId]=useState("");
 const [selectedUnitId,setSelectedUnitId]=useState("");
 const [picker,setPicker]=useState<"lga"|"ward"|"unit"|null>(null);
 useEffect(()=>{let active=true;AsyncStorage.getItem("polleye.community.polling-unit.v1").then(raw=>{if(!active||!raw)return;try{const saved=JSON.parse(raw);if(saved?.lga)setSelectedLga(String(saved.lga));}catch{}});return()=>{active=false;};},[]);

 useEffect(()=>{
  if(scope==="state"||!selectedLga){setGeo(null);setScopeError("");return;}
  let active=true;
  const loadScope=async()=>{setScopeLoading(true);setScopeError("");try{const response=await fetch(api+"/api/public/lga-geography?"+new URLSearchParams({lga:selectedLga,...(data?.election?.id?{election_id:String(data.election.id)}:{})}));if(!response.ok)throw new Error("Area results could not be loaded.");const next=await response.json();if(!active)return;setGeo(next);const wards=Array.isArray(next.wards)?next.wards:[];const ward=wards.find((w:any)=>String(w.id)===selectedWardId)||wards[0];if(ward&&String(ward.id)!==selectedWardId)setSelectedWardId(String(ward.id));const units=ward?.units||[];const unit=units.find((u:any)=>String(u.id)===selectedUnitId)||units[0];if(unit&&String(unit.id)!==selectedUnitId)setSelectedUnitId(String(unit.id));}catch(e){if(active){setGeo(null);setScopeError(e instanceof Error?e.message:"Area results could not be loaded.");}}finally{if(active)setScopeLoading(false);}};void loadScope();return()=>{active=false;};
 },[api,scope,selectedLga,data?.election?.id]);
 const selectedWard=(geo?.wards||[]).find((w:any)=>String(w.id)===selectedWardId)||(geo?.wards||[])[0];
 const selectedUnit=(selectedWard?.units||[]).find((u:any)=>String(u.id)===selectedUnitId)||(selectedWard?.units||[])[0];
 const unitEvidenceIds=Array.isArray(selectedUnit?.evidence_ids)?selectedUnit.evidence_ids:[];
 const scopeParties=useMemo(()=>{
  if(scope==="state"||!geo)return parties;
  const units=scope==="unit"?(selectedUnit?[selectedUnit]:[]):scope==="ward"?(selectedWard?.units||[]):(geo.wards||[]).flatMap((w:any)=>w.units||[]);
  const totals=new Map<string,number>();
  for(const unit of units)if(unit.result_status==="submitted")for(const item of unit.party_totals||[])totals.set(item.party,(totals.get(item.party)||0)+Number(item.votes||0));
  return [...totals].map(([party,votes])=>({party,votes})).sort((a,b)=>b.votes-a.votes||a.party.localeCompare(b.party));
 },[scope,geo,selectedWard,selectedUnit,parties]);
 const totalVotes=scopeParties.reduce((sum,item)=>sum+item.votes,0);
 const standings=scopeParties.map(item=>({party:item.party,votes:item.votes}))
  .sort((a,b)=>b.votes-a.votes||a.party.localeCompare(b.party));
 const top=standings[0];
 const tied=!!top&&top.votes>0&&standings.filter(item=>item.votes===top.votes).length>1;
 const leader=top&&top.votes>0&&!tied?top:null;
 const stateReported=data?.submitted_polling_units??0;
 const stateTotal=data?.total_polling_units??0;
 const childRows=useMemo(()=>{
  if(scope==="state"||!geo)return [];
  if(scope==="lga")return (geo.wards||[]).map((w:any)=>({key:String(w.id),name:w.name,reported:Number(w.submitted_polling_units)||0,total:Number(w.total_polling_units)||0,kind:"wards"}));
  if(scope==="ward")return (selectedWard?.units||[]).map((u:any)=>({key:String(u.id),name:u.name||u.code,reported:u.result_status==="submitted"?1:0,total:1,kind:"units",code:u.code}));
  return selectedUnit?[{key:String(selectedUnit.id),name:selectedUnit.name||selectedUnit.code,reported:selectedUnit.result_status==="submitted"?1:0,total:1,kind:"unit"}]:[];
 },[scope,geo,selectedWard,selectedUnit]);
 const reported=scope==="state"?stateReported:scope==="lga"?Number(geo?.submitted_polling_units)||0:scope==="ward"?Number(selectedWard?.submitted_polling_units)||0:(selectedUnit?.result_status==="submitted"?1:0);
 const total=scope==="state"?stateTotal:scope==="lga"?Number(geo?.total_polling_units)||0:scope==="ward"?Number(selectedWard?.total_polling_units)||0:1;
 const coverage=total?reported/total*100:0;
 const scopeTitle=scope==="state"?"Statewide":scope==="lga"?geo?.lga||"LGA":scope==="ward"?selectedWard?.name||"Ward":selectedUnit?.name||selectedUnit?.code||"Polling unit";
 const reportingTitle=scope==="state"?"Reporting from LGAs":scope==="lga"?"Reporting from Wards":scope==="ward"?"Reporting from Units":"Polling unit reporting status";
 const card=dark?"#172235":"#ffffff",ink=dark?"#edf3fa":"#132440",muted=dark?"#aab8ca":"#64748b",line=dark?"#29384d":"#e5eaf0";
 const soft=dark?"#101a2b":"#f3f6f8";
 const segment=(active:boolean)=>({minHeight:40,flex:1,alignItems:"center" as const,justifyContent:"center" as const,borderRadius:9,backgroundColor:active?"#127267":"transparent"});
 const track={flexDirection:"row" as const,gap:4,padding:4,borderRadius:13,borderWidth:1,borderColor:line,backgroundColor:soft};
 const stat=(label:string,value:string)=><View style={{flex:1,padding:14,gap:3}}><Text style={{fontFamily:"Roboto",fontSize:11,color:muted}}>{label}</Text><Text style={{fontFamily:"RobotoBold",fontSize:21,color:ink,fontVariant:["tabular-nums"]}}>{value}</Text></View>;
 const smallLabel={fontFamily:"RobotoBold" as const,fontSize:11,color:muted};
 const title={fontFamily:"RobotoBold" as const,fontSize:15,color:ink};
 const visibleRows=childRows.filter((item:any)=>String(item.name).toLowerCase().includes(query.toLowerCase())||String(item.code||"").toLowerCase().includes(query.toLowerCase()));
 return <ScrollView contentContainerStyle={{padding:16,paddingBottom:28,gap:14,backgroundColor:dark?"#0b1220":"#ffffff"}} keyboardShouldPersistTaps="handled">
  <View style={{flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:10}}>
   <View style={{flex:1}}><Text numberOfLines={2} style={{fontFamily:"RobotoBold",fontSize:18,color:ink}}>{data?.election?.name??"Rivers State election"}</Text><Text style={{fontFamily:"Roboto",fontSize:11,color:muted,marginTop:3}}>{view==="results"?"Party votes":"Reporting analysis · "+scopeTitle}</Text></View>
   <View style={{borderWidth:1,borderColor:"#B4303E",paddingHorizontal:9,paddingVertical:4,borderRadius:20}}><Text style={{fontFamily:"RobotoBold",fontSize:11,color:dark?"#f29aa4":"#B4303E"}}>UNOFFICIAL</Text></View>
  </View>
     <View style={track}>{([{key:"state",label:"Statewide"},{key:"lga",label:"LGA"},{key:"ward",label:"Ward"},{key:"unit",label:"Unit"}] as const).map(item=><Pressable key={item.key} accessibilityRole="button" accessibilityLabel={item.label+" reporting"} onPress={()=>{setScope(item.key);setQuery("");}} style={segment(scope===item.key)}><Text style={{fontFamily:"RobotoBold",fontSize:12,color:scope===item.key?"#ffffff":ink}}>{item.label}</Text></Pressable>)}</View>
   {scope==="unit"&&<View style={{gap:8}}><Pressable accessibilityRole="button" disabled={!selectedWard} onPress={()=>setPicker("ward")} style={{minHeight:42,paddingHorizontal:10,borderRadius:9,borderWidth:1,borderColor:line,backgroundColor:card,flexDirection:"row",alignItems:"center",justifyContent:"space-between"}}><Text numberOfLines={1} style={{fontFamily:"RobotoBold",fontSize:11,color:ink}}>{selectedWard?.name||"Select ward"}</Text><Feather name="chevron-down" size={15} color={muted}/></Pressable><Pressable accessibilityRole="button" disabled={!selectedUnit} onPress={()=>setPicker("unit")} style={{minHeight:42,paddingHorizontal:10,borderRadius:9,borderWidth:1,borderColor:line,backgroundColor:card,flexDirection:"row",alignItems:"center",justifyContent:"space-between"}}><Text numberOfLines={1} style={{fontFamily:"RobotoBold",fontSize:11,color:ink}}>{selectedUnit?selectedUnit.code+" · "+selectedUnit.name:"Select polling unit"}</Text><Feather name="chevron-down" size={15} color={muted}/></Pressable></View>}
   {(scopeLoading||scopeError)&&scope!=="state"?<View style={{padding:13,borderRadius:12,borderWidth:1,borderColor:line,backgroundColor:card}}>{scopeLoading?<ActivityIndicator color="#127267"/>:<Text style={{fontFamily:"Roboto",fontSize:12,color:muted}}>{scopeError}</Text>}</View>:null}
  <View style={{flexDirection:"row",borderBottomWidth:1,borderBottomColor:line}}>
   {([{key:"results",label:"Results"},{key:"analysis",label:"Analysis"}] as const).map(item=><Pressable key={item.key} accessibilityRole="tab" accessibilityState={{selected:view===item.key}} onPress={()=>setView(item.key)} style={{flex:1,minHeight:42,alignItems:"center",justifyContent:"center",borderBottomWidth:3,borderBottomColor:view===item.key?"#127267":"transparent"}}><Text style={{fontFamily:"RobotoBold",fontSize:13,color:view===item.key?"#127267":muted}}>{item.label}</Text></Pressable>)}
  </View>
  {scope==="unit"&&view==="analysis"?<>\n   {scope==="unit"&&view==="analysis"?<View style={{backgroundColor:card,borderRadius:13,borderWidth:1,borderColor:line,paddingHorizontal:14,paddingVertical:12,gap:5}}>
    <Text style={{fontFamily:"RobotoBold",fontSize:11,color:muted}}>STATUS</Text>
    <Text style={{fontFamily:"RobotoBold",fontSize:17,color:"#127267"}}>{selectedUnit?.result_status==="submitted"?"Submitted":"Awaiting submission"}</Text>
   </View>:null}
   <View style={{backgroundColor:card,borderRadius:13,borderWidth:1,borderColor:line,paddingHorizontal:14,paddingVertical:12,gap:5}}>
    <Text style={{fontFamily:"RobotoBold",fontSize:11,color:muted}}>REPORTING OVERVIEW · {scopeTitle.toUpperCase()}</Text>
    <View style={{flexDirection:"row",alignItems:"baseline",gap:5,flexWrap:"wrap"}}>
     <Text style={{fontFamily:"RobotoBold",fontSize:21,color:ink,fontVariant:["tabular-nums"]}}>{fmt(reported)}</Text>
     <Text style={{fontFamily:"Roboto",fontSize:12,color:muted}}>of {fmt(total)} polling units reported</Text>
    </View>
    <View style={{height:6,backgroundColor:line,borderRadius:6,overflow:"hidden"}}><View style={{height:6,width:(coverage+"%") as `${number}%`,backgroundColor:"#127267",borderRadius:6}}/></View>
    <Text style={{fontFamily:"Roboto",fontSize:10,color:muted}}>{coverage.toFixed(1)}% reporting coverage</Text>
   </View>
  </> : null}\n  {loading&&!data?<View style={{minHeight:150,alignItems:"center",justifyContent:"center",gap:10}}><ActivityIndicator color="#127267"/><Text style={{fontFamily:"RobotoBold",fontSize:13,color:muted}}>Loading provisional results…</Text></View>:error&&!data?<View style={{backgroundColor:card,borderRadius:14,borderWidth:1,borderColor:line,padding:16,gap:10}}><Text style={{fontFamily:"RobotoBold",fontSize:14,color:ink}}>Results are offline</Text><Text style={{fontFamily:"Roboto",fontSize:12,color:muted}}>{error}</Text><Pressable onPress={onRetry} style={{minHeight:46,backgroundColor:"#127267",borderRadius:11,alignItems:"center",justifyContent:"center"}}><Text style={{fontFamily:"RobotoBold",color:"#ffffff"}}>Retry</Text></Pressable></View>:view==="results"?<>
   <View style={{backgroundColor:card,borderRadius:16,borderWidth:1,borderColor:line,padding:14,gap:12}}>
    <Text style={title}>Party results</Text>
    {standings.map((item,index)=>{const share=totalVotes?item.votes/totalVotes*100:0;return <View key={item.party} style={{gap:6,paddingVertical:7,borderBottomWidth:index===standings.length-1?0:1,borderBottomColor:line}}>
     <View style={{flexDirection:"row",alignItems:"center",gap:9}}>
      {partyLogoUrls[item.party]?<Image source={{uri:partyLogoUrls[item.party]}} style={{width:34,height:34,borderRadius:9,backgroundColor:"#ffffff"}} resizeMode="contain"/>:<View style={{width:34,height:34,borderRadius:9,backgroundColor:line,alignItems:"center",justifyContent:"center"}}><Text style={{fontFamily:"RobotoBold",fontSize:9,color:ink}}>{item.party}</Text></View>}
      <View style={{flex:1}}><Text style={{fontFamily:"RobotoBold",fontSize:13,color:ink}}>{item.party}</Text></View>
      <View style={{alignItems:"flex-end"}}><Text style={{fontFamily:"RobotoBold",fontSize:13,color:ink,fontVariant:["tabular-nums"]}}>{fmt(item.votes)}</Text><Text style={{fontFamily:"Roboto",fontSize:10,color:muted}}>{share.toFixed(1)}%</Text></View>
     </View>
     <View style={{height:6,backgroundColor:line,borderRadius:6,overflow:"hidden"}}><View style={{height:6,width:(share+"%") as `${number}%`,backgroundColor:PARTY_COLORS[item.party]||"#64748b",borderRadius:6}}/></View>
    </View>})}
    <Text style={{fontFamily:"Roboto",fontSize:10,lineHeight:15,color:muted}}>All figures are unofficial and provisional. Only INEC declares official results.</Text>
   </View>
   </>:scope==="unit"?<View style={{gap:12}}>
   <View style={{backgroundColor:card,borderWidth:1,borderColor:line,borderRadius:14,padding:14,gap:10}}>
    <Text style={title}>Party votes</Text>
    {(selectedUnit?.party_totals||[]).length?selectedUnit.party_totals.map((item:any)=><View key={item.party} style={{flexDirection:"row",alignItems:"center",justifyContent:"space-between",paddingVertical:8,borderBottomWidth:1,borderBottomColor:line}}><Text style={{fontFamily:"RobotoBold",fontSize:13,color:ink}}>{item.party}</Text><Text style={{fontFamily:"RobotoBold",fontSize:14,color:ink,fontVariant:["tabular-nums"]}}>{fmt(Number(item.votes)||0)}</Text></View>):<Text style={{fontFamily:"Roboto",fontSize:12,color:muted}}>No party vote figures are available for this polling unit.</Text>}
   </View>
   <View style={{backgroundColor:card,borderWidth:1,borderColor:line,borderRadius:14,padding:14,gap:10}}><Text style={title}>Submitted result sheet</Text>{unitEvidenceIds.length?unitEvidenceIds.map((evidenceId:number)=><View key={evidenceId} style={{gap:7}}><Image source={{uri:api+"/api/public/result-evidence/"+evidenceId+"/sheet"}} style={{width:"100%",height:360,borderRadius:9,backgroundColor:soft}} resizeMode="contain"/><Text style={{fontFamily:"Roboto",fontSize:10,color:muted}}>Submitted result sheet · Evidence #{evidenceId}</Text></View>):<Text style={{fontFamily:"Roboto",fontSize:12,color:muted}}>No result sheet image is available for this polling unit.</Text>}</View>
   </View>:view==="analysis"&&(scope==="lga"||scope==="ward")?<View style={{backgroundColor:card,borderWidth:1,borderColor:line,borderRadius:14,padding:14,gap:8}}>
    <Text style={title}>{reportingTitle}</Text>
    {visibleRows.map((item:any)=>scope==="ward"?<View key={item.key} style={{minHeight:68,flexDirection:"row",alignItems:"center",gap:10,borderBottomWidth:1,borderBottomColor:line,paddingVertical:9}}><View style={{flex:1,gap:3}}><Text style={{fontFamily:"RobotoBold",fontSize:12,color:ink}}>{item.name}</Text><Text style={{fontFamily:"Roboto",fontSize:10,color:muted}}>PU Code: {item.code||"Not available"}</Text><Text style={{fontFamily:"RobotoBold",fontSize:10,color:item.reported?"#127267":"#B4303E"}}>{item.reported?"Submitted":"Awaiting submission"}</Text></View><Pressable accessibilityRole="button" onPress={()=>setViewUnit((selectedWard?.units||[]).find((u:any)=>String(u.id)===item.key)||null)} style={{minHeight:42,paddingHorizontal:12,borderRadius:9,backgroundColor:"#127267",alignItems:"center",justifyContent:"center"}}><Text style={{fontFamily:"RobotoBold",fontSize:11,color:"#ffffff"}}>View result</Text></Pressable></View>:<Pressable key={item.key} accessibilityRole="button" accessibilityLabel={"Open "+item.name+" analysis"} onPress={()=>{setSelectedWardId(item.key);setSelectedUnitId("");setQuery("");}} style={{minHeight:56,flexDirection:"row",alignItems:"center",justifyContent:"space-between",borderBottomWidth:1,borderBottomColor:line,gap:8,paddingVertical:7}}><View style={{flex:1,gap:3}}><Text style={{fontFamily:"RobotoBold",fontSize:12,color:ink}}>{item.name}</Text><Text style={{fontFamily:"Roboto",fontSize:10,color:muted}}>{fmt(item.reported)} / {fmt(item.total)} units</Text></View><View style={{alignItems:"center",flexDirection:"row",gap:8}}><Text style={{fontFamily:"RobotoBold",fontSize:12,color:"#127267"}}>{item.total?(item.reported/item.total*100).toFixed(1):"0.0"}%</Text><Feather name="chevron-right" size={17} color={muted}/></View></Pressable>)}
    {!visibleRows.length?<Text style={{fontFamily:"Roboto",fontSize:12,color:muted}}>No reporting records match this search.</Text>:null}
   </View>:scope==="state"?<View style={{gap:12}}>
   <Text style={{fontFamily:"RobotoBold",fontSize:16,color:ink}}>Reporting overview</Text>
   <Text style={{fontFamily:"Roboto",fontSize:12,lineHeight:18,color:muted}}>This view summarises report coverage and data completeness. It does not predict outcomes or rank areas by candidate advantage.</Text>
   <View style={{flexDirection:"row",gap:9}}>
    <View style={{flex:1,backgroundColor:card,borderWidth:1,borderColor:line,borderRadius:14,padding:13}}><Text style={smallLabel}>{scope==="state"?"Units reported":scope==="lga"?"Units reported":"Units reported"}</Text><Text style={{fontFamily:"RobotoBold",fontSize:22,color:ink}}>{fmt(reported)}</Text></View>
    <View style={{flex:1,backgroundColor:card,borderWidth:1,borderColor:line,borderRadius:14,padding:13}}><Text style={smallLabel}>Coverage</Text><Text style={{fontFamily:"RobotoBold",fontSize:22,color:ink}}>{coverage.toFixed(1)}%</Text></View>
   </View>
   <View style={{backgroundColor:card,borderWidth:1,borderColor:line,borderRadius:14,padding:14,gap:8}}><Text style={title}>{reportingTitle}</Text>{scope==="state"?lgas.map(item=><Pressable key={item.lga} accessibilityRole="button" accessibilityLabel={"Open "+item.lga+" analysis"} onPress={()=>{setSelectedLga(item.lga);setSelectedWardId("");setSelectedUnitId("");setGeo(null);setScope("lga");setQuery("");}} style={{minHeight:56,flexDirection:"row",alignItems:"center",justifyContent:"space-between",borderBottomWidth:1,borderBottomColor:line,gap:8,paddingVertical:7}}><View style={{flex:1,gap:3}}><Text style={{fontFamily:"RobotoBold",fontSize:12,color:ink}}>{item.lga}</Text><Text style={{fontFamily:"Roboto",fontSize:10,color:muted}}>{fmt(item.submitted_polling_units)} / {fmt(item.total_polling_units)} units</Text></View><View style={{alignItems:"flex-end",flexDirection:"row",gap:8}}><Text style={{fontFamily:"RobotoBold",fontSize:12,color:"#127267"}}>{item.total_polling_units?(item.submitted_polling_units/item.total_polling_units*100).toFixed(1):"0.0"}%</Text><Feather name="chevron-right" size={17} color={muted}/></View></Pressable>):visibleRows.map((item:any)=>scope==="ward"&&view==="analysis"?<View key={item.key} style={{minHeight:68,flexDirection:"row",alignItems:"center",gap:10,borderBottomWidth:1,borderBottomColor:line,paddingVertical:9}}><View style={{flex:1,gap:3}}><Text style={{fontFamily:"RobotoBold",fontSize:12,color:ink}}>{item.name}</Text><Text style={{fontFamily:"Roboto",fontSize:10,color:muted}}>PU Code: {item.code||"Not available"}</Text><Text style={{fontFamily:"RobotoBold",fontSize:10,color:item.reported?"#127267":"#B4303E"}}>{item.reported?"Submitted":"Awaiting submission"}</Text></View><Pressable accessibilityRole="button" onPress={()=>setViewUnit((selectedWard?.units||[]).find((u:any)=>String(u.id)===item.key)||null)} style={{minHeight:42,paddingHorizontal:12,borderRadius:9,backgroundColor:"#127267",alignItems:"center",justifyContent:"center"}}><Text style={{fontFamily:"RobotoBold",fontSize:11,color:"#ffffff"}}>View result</Text></Pressable></View>:<Pressable key={item.key} accessibilityRole="button" accessibilityLabel={"Open "+item.name+" analysis"} onPress={()=>{if(scope==="lga"&&item.kind==="wards"){setSelectedWardId(item.key);setSelectedUnitId("");setScope("ward");setQuery("");}}} disabled={scope!=="lga"||item.kind!=="wards"} style={{minHeight:56,flexDirection:"row",alignItems:"center",justifyContent:"space-between",borderBottomWidth:1,borderBottomColor:line,gap:8,paddingVertical:7}}><View style={{flex:1,gap:3}}><Text style={{fontFamily:"RobotoBold",fontSize:12,color:ink}}>{item.name}</Text><Text style={{fontFamily:"Roboto",fontSize:10,color:muted}}>{fmt(item.reported)} / {fmt(item.total)} {item.kind}</Text></View><View style={{alignItems:"center",flexDirection:"row",gap:8}}><Text style={{fontFamily:"RobotoBold",fontSize:12,color:"#127267"}}>{item.total?(item.reported/item.total*100).toFixed(1):"0.0"}%</Text>{scope==="lga"&&<Feather name="chevron-right" size={17} color={muted}/>}</View></Pressable>)}</View>
   </View>:null}
  <Text style={{fontFamily:"Roboto",fontSize:10,lineHeight:15,color:muted,textAlign:"center"}}>UNOFFICIAL MONITORING DATA · PROVISIONAL · NOT AN INEC DECLARATION</Text>
  <Modal visible={!!picker} transparent animationType="fade" onRequestClose={()=>setPicker(null)}><View style={{flex:1,backgroundColor:"rgba(0,0,0,0.5)",justifyContent:"center",padding:22}}><View style={{maxHeight:"75%",backgroundColor:card,borderRadius:16,padding:15,gap:10}}><View style={{flexDirection:"row",alignItems:"center",justifyContent:"space-between"}}><Text style={{fontFamily:"RobotoBold",fontSize:16,color:ink}}>{picker==="lga"?"Select LGA":picker==="ward"?"Select ward":"Select polling unit"}</Text><Pressable accessibilityRole="button" onPress={()=>setPicker(null)} style={{minWidth:42,minHeight:42,alignItems:"center",justifyContent:"center"}}><Feather name="x" size={20} color={ink}/></Pressable></View><ScrollView keyboardShouldPersistTaps="handled">{(picker==="lga"?(data?.lga_results||[]).map((x:any)=>({id:x.lga,label:x.lga})):picker==="ward"?(geo?.wards||[]).map((x:any)=>({id:String(x.id),label:x.name})):picker==="unit"?(selectedWard?.units||[]).map((x:any)=>({id:String(x.id),label:x.code+" · "+x.name})):[]).map((item:any)=><Pressable key={String(item.id)} accessibilityRole="button" onPress={()=>{if(picker==="lga"){setSelectedLga(String(item.id));setSelectedWardId("");setSelectedUnitId("");setGeo(null);}else if(picker==="ward"){setSelectedWardId(String(item.id));setSelectedUnitId("");}else setSelectedUnitId(String(item.id));setPicker(null);}} style={{minHeight:48,justifyContent:"center",borderBottomWidth:1,borderBottomColor:line}}><Text style={{fontFamily:"Roboto",fontSize:13,color:ink}}>{item.label}</Text></Pressable>)}</ScrollView></View></View></Modal>
  <Modal visible={!!viewUnit} transparent animationType="slide" onRequestClose={()=>setViewUnit(null)}><View style={{flex:1,backgroundColor:"rgba(0,0,0,0.55)",justifyContent:"flex-end"}}><View style={{maxHeight:"88%",backgroundColor:card,borderTopLeftRadius:22,borderTopRightRadius:22,padding:18,gap:12}}><View style={{flexDirection:"row",alignItems:"center",justifyContent:"space-between"}}><View style={{flex:1,paddingRight:12}}><Text style={{fontFamily:"RobotoBold",fontSize:17,color:ink}}>Polling unit result</Text><Text style={{fontFamily:"Roboto",fontSize:11,color:muted,marginTop:3}}>{viewUnit?.name||viewUnit?.code} · PU Code: {viewUnit?.code||"Not available"}</Text></View><Pressable accessibilityRole="button" accessibilityLabel="Close result" onPress={()=>setViewUnit(null)} style={{width:42,height:42,alignItems:"center",justifyContent:"center",borderRadius:21,backgroundColor:soft}}><Feather name="x" size={21} color={ink}/></Pressable></View><ScrollView contentContainerStyle={{gap:12,paddingBottom:8}}><View style={{padding:12,borderRadius:11,backgroundColor:soft,gap:4}}><Text style={{fontFamily:"RobotoBold",fontSize:10,color:muted}}>SUBMISSION STATUS</Text><Text style={{fontFamily:"RobotoBold",fontSize:14,color:viewUnit?.result_status==="submitted"?"#127267":"#B4303E"}}>{viewUnit?.result_status==="submitted"?"Submitted":"Awaiting submission"}</Text></View><View style={{borderWidth:1,borderColor:line,borderRadius:12,padding:13,gap:8}}><Text style={title}>Party votes</Text>{(viewUnit?.party_totals||[]).length?<Animated.ScrollView nestedScrollEnabled showsVerticalScrollIndicator={false} style={{maxHeight:280}} contentContainerStyle={{paddingVertical:2}} scrollEventThrottle={16} onScroll={Animated.event([{nativeEvent:{contentOffset:{y:partyScrollY}}}],{useNativeDriver:true})}>{[...(viewUnit?.party_totals||[])].sort((a:any,b:any)=>(Number(b.votes)||0)-(Number(a.votes)||0)||String(a.party).localeCompare(String(b.party))).map((item:any,index:number)=>{const candidate=candidateRoster.find(([,party])=>String(party).trim().toUpperCase()===String(item.party).trim().toUpperCase())?.[0];const opacity=partyScrollY.interpolate({inputRange:[Math.max(0,index*76-110),index*76,index*76+145],outputRange:[0.38,1,0.38],extrapolate:"clamp"});return <Animated.View key={item.party} style={{opacity,flexDirection:"row",alignItems:"center",gap:11,paddingVertical:10,borderBottomWidth:1,borderBottomColor:line}}>{partyLogoUrls[String(item.party).trim().toUpperCase()]?<Image source={{uri:partyLogoUrls[String(item.party).trim().toUpperCase()]}} style={{width:40,height:40,borderRadius:10,backgroundColor:"#ffffff",borderWidth:1,borderColor:line}} resizeMode="contain"/>:<View style={{width:40,height:40,borderRadius:10,backgroundColor:soft,borderWidth:1,borderColor:line,alignItems:"center",justifyContent:"center"}}><Text style={{fontFamily:"RobotoBold",fontSize:9,color:ink}}>{item.party}</Text></View>}<View style={{flex:1,gap:3}}><Text style={{fontFamily:"RobotoBold",fontSize:13,color:ink}}>{item.party}</Text><Text numberOfLines={2} style={{fontFamily:"Roboto",fontSize:11,color:muted}}>{candidate||"Candidate name not available"}</Text></View><View style={{alignItems:"flex-end",minWidth:58}}><Text style={{fontFamily:"RobotoBold",fontSize:14,color:ink,fontVariant:["tabular-nums"]}}>{fmt(Number(item.votes)||0)}</Text><Text style={{fontFamily:"Roboto",fontSize:10,color:muted}}>votes</Text></View></Animated.View>})}</Animated.ScrollView>:<Text style={{fontFamily:"Roboto",fontSize:12,color:muted}}>No party vote figures are available for this polling unit.</Text>}</View><View style={{borderWidth:1,borderColor:line,borderRadius:12,padding:13,gap:9}}><Text style={title}>Uploaded result sheet</Text>{Array.isArray(viewUnit?.evidence_ids)&&viewUnit.evidence_ids.length?viewUnit.evidence_ids.map((id:number)=><View key={id} style={{gap:5}}><Image source={{uri:api+"/api/public/result-evidence/"+id+"/sheet"}} style={{width:"100%",height:320,borderRadius:9,backgroundColor:soft}} resizeMode="contain"/><Text style={{fontFamily:"Roboto",fontSize:10,color:muted}}>Submitted result sheet · Evidence #{id}</Text></View>):<Text style={{fontFamily:"Roboto",fontSize:12,color:muted}}>No uploaded result sheet is available for this polling unit.</Text>}</View></ScrollView><Pressable accessibilityRole="button" onPress={()=>{const totals=(viewUnit?.party_totals||[]).map((item:any)=>item.party+": "+fmt(Number(item.votes)||0)).join("\n");const evidence=(viewUnit?.evidence_ids||[]).map((id:number)=>api+"/api/public/result-evidence/"+id+"/sheet").join("\n");void Share.share({title:"Polling unit result",message:"PollEye · Unofficial polling unit result\n"+(viewUnit?.name||"")+"\nPU Code: "+(viewUnit?.code||"Not available")+"\nStatus: "+(viewUnit?.result_status==="submitted"?"Submitted":"Awaiting submission")+"\n\nParty votes:\n"+(totals||"No party vote figures available.")+"\n\nUploaded result sheet:\n"+(evidence||"No uploaded sheet available.")+"\n\nProvisional monitoring data; not an INEC declaration."});}} style={{minHeight:48,backgroundColor:"#127267",borderRadius:12,flexDirection:"row",alignItems:"center",justifyContent:"center",gap:8}}><Feather name="share-2" size={17} color="#ffffff"/><Text style={{fontFamily:"RobotoBold",fontSize:13,color:"#ffffff"}}>Share result</Text></Pressable></View></View></Modal>
 </ScrollView>;
}

function FirstRunChoice({dark,onFind,onAgent}:{dark:boolean;onFind:()=>void;onAgent:()=>void}) {
  const background=dark?"#0b1220":"#F2F7F4";
  const card=dark?"#172235":"#ffffff";
  const border=dark?"#29384d":"#dce8df";
  const primary=dark?"#edf3fa":"#11201A";
  const muted=dark?"#aab8ca":"#5F6B66";
  return <View style={{flex:1,backgroundColor:background,justifyContent:"center",padding:20}}>
    <View style={{alignItems:"center",marginBottom:28}}>
      <View style={{width:66,height:66,borderRadius:22,backgroundColor:dark?"#183d35":"#e2f3e9",alignItems:"center",justifyContent:"center",marginBottom:18}}>
        <Feather name="map-pin" size={30} color="#008751"/>
      </View>
      <Text style={{fontFamily:"RobotoBold",fontSize:25,color:primary,textAlign:"center"}}>Welcome to PollEye</Text>
      <Text style={{fontFamily:"Roboto",fontSize:14,lineHeight:21,color:muted,textAlign:"center",marginTop:9}}>To get started, choose how you want to continue.</Text>
    </View>
    <Pressable onPress={onFind} style={{backgroundColor:card,borderColor:"#008751",borderWidth:1.5,borderRadius:18,padding:18,flexDirection:"row",alignItems:"center",gap:14,marginBottom:13}}>
      <View style={{width:46,height:46,borderRadius:14,backgroundColor:dark?"#183d35":"#e7f5ec",alignItems:"center",justifyContent:"center"}}><Feather name="map-pin" size={22} color="#008751"/></View>
      <View style={{flex:1}}><Text style={{fontFamily:"RobotoBold",fontSize:16,color:primary}}>Find My Polling Unit</Text><Text style={{fontFamily:"Roboto",fontSize:12,color:muted,marginTop:4}}>Select and save your polling unit to continue to the app.</Text></View>
      <Feather name="chevron-right" size={21} color="#008751"/>
    </Pressable>
    <Pressable onPress={onAgent} style={{backgroundColor:card,borderColor:border,borderWidth:1,borderRadius:18,padding:18,flexDirection:"row",alignItems:"center",gap:14}}>
      <View style={{width:46,height:46,borderRadius:14,backgroundColor:dark?"#24334a":"#edf1f5",alignItems:"center",justifyContent:"center"}}><Feather name="shield" size={22} color={dark?"#c5d3e5":"#40536b"}/></View>
      <View style={{flex:1}}><Text style={{fontFamily:"RobotoBold",fontSize:16,color:primary}}>Registered agent?</Text><Text style={{fontFamily:"Roboto",fontSize:12,color:muted,marginTop:4}}>Sign in to your authorised PollEye account.</Text></View>
      <Feather name="chevron-right" size={21} color={muted}/>
    </Pressable>
    <Text style={{fontFamily:"Roboto",fontSize:11,lineHeight:17,color:muted,textAlign:"center",marginTop:22}}>You must select a polling unit or sign in with an authorised agent account before entering PollEye.</Text>
  </View>;
}

function LivePartyCup({party,rank,votes,color,logo,fillPercent}:{party:string;rank:number;votes:number;color?:string;logo?:string;fillPercent:number}){
 const countValue=useRef(new Animated.Value(0)).current;
 const fillValue=useRef(new Animated.Value(0)).current;
 const [shownVotes,setShownVotes]=useState(0);
 useEffect(()=>{
  const listener=countValue.addListener(({value})=>setShownVotes(Math.round(value)));
  Animated.timing(countValue,{toValue:votes,duration:750,useNativeDriver:false}).start();
  return()=>countValue.removeListener(listener);
 },[countValue,votes]);
 useEffect(()=>{Animated.timing(fillValue,{toValue:fillPercent,duration:800,useNativeDriver:false}).start();},[fillValue,fillPercent]);
 const fillHeight=fillValue.interpolate({inputRange:[0,100],outputRange:[0,88],extrapolate:"clamp"});
 return <View style={s.liveCupItem}>
  <View style={s.liveCupStage}>
   <View style={s.liveCupShell}>
    <View style={s.liveCupInner}>
     {!!color&&<Animated.View style={[s.liveCupFill,{height:fillHeight,backgroundColor:color}]}/>}
    </View>
    {logo?<Image source={{uri:logo}} style={s.liveCupLogo} resizeMode="contain"/>:<View style={s.liveCupLogoFallback}><Text style={s.liveCupLogoFallbackText}>{party}</Text></View>}
   </View>
   <View style={s.liveCupRank}><Text style={s.liveCupRankText}>{rank}</Text></View>
  </View>
  <Text style={s.liveCupParty}>{party}</Text>
  <Text style={s.liveCupVotes}>{fmt(shownVotes)}</Text>
  {!color&&<Text style={s.liveCupMissing}>Colour not assigned</Text>}
 </View>;
}
function Metric({label,value}:{label:string;value:string}){return <View style={s.metric}><Text style={s.metricValue}>{value}</Text><Text style={s.metricLabel}>{label}</Text></View>}
function QuickAction({icon,title,color,onPress}:{icon:keyof typeof Feather.glyphMap;title:string;color:string;onPress:()=>void}){return <Pressable onPress={onPress} style={s.action}><View style={[s.actionIcon,{backgroundColor:color}]}><AppIcon name={icon} color="#fff" size={19}/></View><Text style={s.actionTitle}>{title}</Text><AppIcon name="arrow-up-right" color="#8a95a5" size={16}/></Pressable>}
function Loading(){return <View style={s.loading}><ActivityIndicator color="#008751"/><Text style={s.muted}>Loading election information…</Text></View>}
function ErrorBox({message,retry}:{message:string;retry:()=>void}){return <View style={s.error}><Text style={s.errorText}>{message}</Text><Pressable onPress={retry}><Text style={s.retry}>Try again</Text></Pressable></View>}
function Notice(){return <View style={s.notice}><AppIcon name="shield" color="#008751" size={17}/><Text style={s.noticeText}>PollEye displays unofficial monitoring submissions. Only INEC declares official election results.</Text></View>}
function SelectField({label,value,options,onChange,placeholder="Select"}:{label:string;value:string;options:string[];onChange:(v:string)=>void;placeholder?:string}){const [open,setOpen]=useState(false);return <><Text style={s.fieldLabel}>{label}</Text><Pressable onPress={()=>setOpen(true)} style={s.select}><Text style={{color:value?"#12233d":"#8994a5",fontSize:13,flex:1}}>{value||placeholder}</Text><AppIcon name="chevron-down" color="#718096" size={18}/></Pressable><Modal visible={open} transparent animationType="slide" onRequestClose={()=>setOpen(false)}><Pressable style={s.modalShade} onPress={()=>setOpen(false)}><View style={s.modalSheet}><Text style={s.sectionTitle}>{label}</Text><ScrollView style={{maxHeight:360}}>{options.map(item=><Pressable key={item} onPress={()=>{onChange(item);setOpen(false)}} style={s.option}><Text style={s.optionText}>{item}</Text>{item===value&&<AppIcon name="check" color="#008751"/>}</Pressable>)}</ScrollView><Pressable onPress={()=>setOpen(false)} style={s.secondaryButton}><Text style={s.secondaryText}>Close</Text></Pressable></View></Pressable></Modal></>}
type UnitOption={id:number;code:string;name:string;lga:string;ward:string};type ElectionOption={id:number;name:string};type PartyOption={acronym:string;name:string};
type ReportUnit={id:number;code:string;name:string;lga:string;ward:string};
function ReportScreen({dark,onLocate}:{dark:boolean;onLocate:()=>void}){
 const [unit,setUnit]=useState<ReportUnit|null>(null);
 const [electionId,setElectionId]=useState<number|null>(null);
 const [selected,setSelected]=useState("");
 const [note,setNote]=useState("");
 const [photo,setPhoto]=useState<ImagePicker.ImagePickerAsset|null>(null);
 const [busy,setBusy]=useState(false);
 const [loading,setLoading]=useState(true);
 const [error,setError]=useState("");
 const [success,setSuccess]=useState("");
 const categories=[
  {label:"Voting is still going on here",icon:"alert-triangle" as const},
  {label:"Voting has ended here",icon:"check-circle" as const},
  {label:"Result not posted",icon:"file-text" as const},
  {label:"Late opening",icon:"clock" as const},
  {label:"BVAS not working",icon:"smartphone" as const},
  {label:"Vote buying",icon:"dollar-sign" as const},
  {label:"Missing materials",icon:"package" as const},
  {label:"Violence",icon:"zap" as const},
  {label:"Intimidation",icon:"user" as const},
  {label:"Voting was cancelled here",icon:"alert-triangle" as const},
  {label:"Collation centre moved",icon:"map-pin" as const},
  {label:"Officials missing at collation",icon:"list" as const},
  {label:"Agents turned away at collation",icon:"shield" as const},
  {label:"Something else",icon:"more-horizontal" as const},
 ];
 useEffect(()=>{
  let active=true;
  Promise.all([
   fetch(API+"/api/operations/public/incidents/options").then(async r=>{if(!r.ok)throw new Error("Incident reporting is temporarily unavailable.");return r.json()}),
   import("@react-native-async-storage/async-storage").then(m=>m.default.getItem("polleye.community.polling-unit.v1")),
  ]).then(([options,raw])=>{
   if(!active)return;
   const elections=options.elections??[];
   if(elections.length)setElectionId(Number(elections[0].id));
   if(raw){try{const saved=JSON.parse(raw);if(saved?.id)setUnit({id:Number(saved.id),code:String(saved.code??""),name:String(saved.name??""),lga:String(saved.lga??""),ward:String(saved.ward??"")});}catch{}}
  }).catch(e=>{if(active)setError(e instanceof Error?e.message:"Could not load report details.");})
   .finally(()=>{if(active)setLoading(false)});
  return()=>{active=false};
 },[]);
 const choosePhoto=async()=>{
  setError("");
  const permission=await ImagePicker.requestMediaLibraryPermissionsAsync();
  if(!permission.granted){setError("Photo library access is needed to attach an image.");return;}
  const result=await ImagePicker.launchImageLibraryAsync({mediaTypes:["images"],quality:0.85,allowsEditing:false});
  if(!result.canceled){const asset=result.assets[0];if(asset.fileSize&&asset.fileSize>10*1024*1024){setError("Please choose a photo smaller than 10 MB.");return;}setPhoto(asset);}
 };
 const submit=async()=>{
  setError("");setSuccess("");
  if(!unit){setError("Select your polling unit before sending a report.");return;}
  if(!electionId){setError("Election details are unavailable. Please try again later.");return;}
  if(!selected){setError("Select the problem you want to report.");return;}
  setBusy(true);
  try{
   const body=new FormData();
   body.append("election_id",String(electionId));
   body.append("polling_unit_id",String(unit.id));
   body.append("category",selected);
   body.append("severity",selected==="Violence"||selected==="Intimidation"?"high":"medium");
   body.append("description",note.trim()||("Report: "+selected));
   if(photo)body.append("files",{uri:photo.uri,name:photo.fileName||"incident-photo.jpg",type:photo.mimeType||"image/jpeg"} as any);
   const response=await fetch(API+"/api/operations/public/incidents",{method:"POST",body});
   if(!response.ok){const detail=await response.json().catch(()=>({}));throw new Error(typeof detail.detail==="string"?detail.detail:"Could not send your report. Please try again.");}
   const result=await response.json();
   setSuccess("Your report has been recorded. Reference: "+(result.incident_id??"received")+".");
   setSelected("");setNote("");setPhoto(null);
  }catch(e){setError(e instanceof Error?e.message:"Network error. Please try again.");}
  finally{setBusy(false);}
 };
 const card=dark?{backgroundColor:"#172235",borderColor:"#29384d"}:null;
 const ink=dark?{color:"#edf3fa"}:null;
 const muted=dark?{color:"#aab8ca"}:null;
 return <ScrollView style={dark&&s.darkContent} contentContainerStyle={[s.reportContent,dark&&s.darkContent]} keyboardShouldPersistTaps="handled">
  <Text style={[s.reportSubtitle,muted]}>At {unit?[unit.name,unit.ward,unit.lga].filter(Boolean).join(", "):"your selected polling unit"}</Text>
  {!unit&&!loading&&<Pressable onPress={onLocate} style={[s.reportUnitPrompt,card]}><Feather name="map-pin" size={18} color="#008751"/><Text style={s.reportUnitPromptText}>Select your polling unit</Text><Feather name="chevron-right" size={18} color="#008751"/></Pressable>}
  {loading&&<View style={s.reportLoading}><ActivityIndicator color="#008751"/><Text style={[s.reportHint,muted]}>Loading your polling unit…</Text></View>}
  {!!error&&<View style={s.reportError}><Text style={s.reportErrorText}>{error}</Text></View>}
  {!!success&&<View style={s.reportSuccess}><Feather name="check-circle" size={18} color="#008751"/><Text style={s.reportSuccessText}>{success}</Text></View>}
  <View style={s.reportChoices}>{categories.map(item=>{
   const active=selected===item.label;
   return <Pressable key={item.label} accessibilityRole="button" accessibilityState={{selected:active}} onPress={()=>setSelected(item.label)} style={[s.reportChoice,card,active&&s.reportChoiceSelected,active&&dark&&{backgroundColor:"#153a30"}]}>
    <View style={[s.reportChoiceIcon,dark&&{backgroundColor:"#183d35"},active&&!dark&&s.reportChoiceIconSelected]}><Feather name={item.icon} size={19} color="#008751"/></View>
    <Text style={[s.reportChoiceLabel,ink]}>{item.label}</Text>
    {active&&<Feather name="check-circle" size={18} color="#008751"/>}
   </Pressable>;
  })}</View>
  <TextInput value={note} onChangeText={setNote} multiline maxLength={1500} textAlignVertical="top" placeholder="Add a note (optional). No names." placeholderTextColor="#829087" style={[s.reportNote,card,ink]}/>
  <Pressable onPress={()=>void choosePhoto()} style={[s.reportPhotoButton,dark&&{backgroundColor:"#172235"}]}><Feather name="camera" size={18} color="#008751"/><Text style={s.reportPhotoText}>{photo?"Change photo":"Add a photo (optional)"}</Text></Pressable>
  {photo&&<View style={[s.reportPhotoPreview,card]}><Image source={{uri:photo.uri}} style={s.reportPhotoImage} resizeMode="cover"/><View style={{flex:1}}><Text style={[s.reportPhotoName,ink]} numberOfLines={1}>{photo.fileName||"Photo selected"}</Text><Text style={[s.reportHint,muted]}>Photo attached</Text></View><Pressable accessibilityLabel="Remove photo" onPress={()=>setPhoto(null)}><Feather name="x-circle" size={21} color="#607168"/></Pressable></View>}
  <View style={s.reportWarning}><Feather name="alert-triangle" size={18} color="#93651b"/><Text style={s.reportWarningText}>Leave the area if you are in danger.</Text></View>
  <Pressable disabled={!selected||!unit||busy||loading} onPress={()=>void submit()} style={[s.reportSubmit,(!selected||!unit||busy||loading)&&s.reportSubmitDisabled]}><Text style={s.reportSubmitText}>{busy?"Sending report…":"Send report"}</Text></Pressable>
 </ScrollView>;
}
function Field({label,value,onChangeText,keyboardType="default",multiline=false}:{label:string;value:string;onChangeText:(v:string)=>void;keyboardType?:"default"|"number-pad"|"phone-pad";multiline?:boolean}){return <View style={{marginTop:13}}><Text style={s.fieldLabel}>{label}</Text><TextInput value={value} onChangeText={onChangeText} keyboardType={keyboardType} multiline={multiline} textAlignVertical={multiline?"top":"center"} style={[s.field,multiline&&{height:110}]}/></View>}
function PrimaryButton({title,onPress,disabled=false}:{title:string;onPress:()=>void;disabled?:boolean}){return <Pressable disabled={disabled} onPress={onPress} style={[s.primaryButton,disabled&&{opacity:.45}]}><Text style={s.primaryText}>{title}</Text></Pressable>}
function SecondaryButton({title,onPress,disabled=false}:{title:string;onPress:()=>void;disabled?:boolean}){return <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={[s.secondaryButton,disabled&&{opacity:.45}]}><Text style={s.primaryText}>{title}</Text></Pressable>}
const s=StyleSheet.create({liveResultsCard:{padding:14,marginTop:4},liveCupGrid:{flexDirection:"row",flexWrap:"wrap",justifyContent:"space-between",rowGap:20,marginTop:18,marginBottom:18},liveCupItem:{width:"31.5%",alignItems:"center",minHeight:156},liveCupStage:{width:94,height:112,alignItems:"center",justifyContent:"center",position:"relative"},liveCupShell:{width:84,height:106,backgroundColor:"#ffffff",borderWidth:1.5,borderColor:"#dce6df",borderRadius:13,borderBottomLeftRadius:19,borderBottomRightRadius:19,overflow:"hidden",alignItems:"center",justifyContent:"flex-end"},liveCupInner:{position:"absolute",bottom:4,width:"76%",height:92,borderRadius:9,overflow:"hidden",alignSelf:"center",backgroundColor:"#f7faf8"},liveCupFill:{position:"absolute",bottom:0,left:0,right:0,borderBottomLeftRadius:8,borderBottomRightRadius:8},liveCupLogo:{position:"absolute",top:17,width:43,height:43,borderRadius:22,backgroundColor:"#ffffff",borderWidth:1,borderColor:"#e0e8e2"},liveCupLogoFallback:{position:"absolute",top:17,width:43,height:43,borderRadius:22,backgroundColor:"#ffffff",borderWidth:1,borderColor:"#e0e8e2",alignItems:"center",justifyContent:"center",padding:3},liveCupLogoFallbackText:{fontFamily:"RobotoBold",fontSize:10,color:"#24372c",textAlign:"center"},liveCupRank:{position:"absolute",top:0,right:0,width:23,height:23,borderRadius:12,backgroundColor:"#12233d",alignItems:"center",justifyContent:"center",borderWidth:2,borderColor:"#ffffff"},liveCupRankText:{fontFamily:"RobotoBold",fontSize:10,color:"#ffffff"},liveCupParty:{fontFamily:"RobotoBold",fontSize:13,fontWeight:"700",color:"#11201A",marginTop:5},liveCupVotes:{fontFamily:"RobotoBold",fontSize:13,fontWeight:"700",color:"#42564a",marginTop:2,fontVariant:["tabular-nums"]},liveCupMissing:{fontFamily:"Roboto",fontSize:9,color:"#8b6b2b",marginTop:2},waitingResults:{minHeight:150,alignItems:"center",justifyContent:"center",gap:10},waitingResultsText:{fontFamily:"RobotoBold",fontSize:15,fontWeight:"700",color:"#66766c"},liveSource:{fontFamily:"RobotoBold",fontSize:11,fontWeight:"700",lineHeight:16,color:"#43554a",marginTop:5},liveMeta:{fontFamily:"Roboto",fontSize:10,lineHeight:15,color:"#758279",marginTop:7},
safe:{flex:1,backgroundColor:"#F2F7F4"},darkSafe:{backgroundColor:"#0b1220"},darkNav:{backgroundColor:"#0b1220",borderTopColor:"#29384d"},darkNavLabel:{color:"#9fb0c8"},darkPageHeader:{backgroundColor:"#0b1220",borderBottomColor:"#29384d"},darkBody:{backgroundColor:"#0b1220"},darkContent:{backgroundColor:"#0b1220"},darkText:{color:"#edf3fa"},darkCard:{backgroundColor:"#172235",borderColor:"#29384d"},notificationShade:{flex:1,backgroundColor:"rgba(0,0,0,.55)",justifyContent:"flex-end"},notificationSheet:{backgroundColor:"#fff",padding:20,borderTopLeftRadius:24,borderTopRightRadius:24,minHeight:260},notificationHead:{flexDirection:"row",alignItems:"center",justifyContent:"space-between",marginBottom:18},notificationItem:{flexDirection:"row",alignItems:"center",gap:12,paddingVertical:16,borderTopWidth:1,borderTopColor:"#e8edf2"},notificationEmpty:{alignItems:"center",justifyContent:"center",gap:9,paddingVertical:28},leaderParty:{fontSize:25,fontFamily: "RobotoBold", fontWeight:"900",color:"#008751",marginTop:8},leaderCandidate:{fontSize:16,fontFamily: "RobotoBold", fontWeight:"800",color:"#12233d",marginTop:4},leaderVotes:{fontSize:16,fontFamily: "RobotoBold", fontWeight:"800",color:"#12233d",marginTop:4},mapCard:{backgroundColor:"#fff",borderRadius:20,borderWidth:1,borderColor:"#e8edf2",padding:14,gap:12},mapCardHead:{flexDirection:"row",alignItems:"center",gap:10},mapPreview:{height:390,borderRadius:14,backgroundColor:"#eef2f7"},mapOpen:{minHeight:42,borderRadius:12,backgroundColor:"#008751",flexDirection:"row",alignItems:"center",justifyContent:"center",gap:8},mapOpenText:{fontSize:12,fontFamily: "RobotoBold", fontWeight:"900",color:"#ffffff"},locatorCard:{backgroundColor:"#fff",borderRadius:18,borderWidth:1,borderColor:"#dcebe7",padding:14,flexDirection:"row",alignItems:"center",gap:10},locatorIcon:{width:40,height:40,borderRadius:13,backgroundColor:"#eaf5f3",alignItems:"center",justifyContent:"center"},locatorButton:{backgroundColor:"#008751",paddingHorizontal:13,paddingVertical:11,borderRadius:11},locatorButtonText:{color:"#fff",fontSize:11,fontFamily: "RobotoBold", fontWeight:"900"},topbar:{backgroundColor:"#132440",paddingHorizontal:18,paddingBottom:16,flexDirection:"row",alignItems:"center",gap:10},headerLogo:{width:118,height:46},roundHeader:{width:38,height:38,borderRadius:19,borderWidth:1,borderColor:"rgba(255,255,255,0.16)",alignItems:"center",justifyContent:"center"},roundHeaderPressed:{backgroundColor:"rgba(255,255,255,0.22)"},notificationDot:{position:"absolute",right:9,top:8,width:9,height:9,borderRadius:5,backgroundColor:"#f4b740",borderWidth:1.5,borderColor:"#132440"},brand:{color:"#000000",fontFamily: "RobotoBold", fontWeight:"900",fontSize:19,letterSpacing:.2},brandSub:{color:"#555555",fontSize:8,fontFamily: "RobotoBold", fontWeight:"800",letterSpacing:1.4,marginTop:2},refresh:{width:38,height:38,borderRadius:12,backgroundColor:"#30343b0d",alignItems:"center",justifyContent:"center"},body:{flex:1,backgroundColor:"#F2F7F4"},content:{padding:18,paddingTop:30,paddingBottom:28,gap:15,backgroundColor:"#F2F7F4"},reportHeaderTitle:{fontFamily:"RobotoBold",fontSize:24,fontWeight:"700",color:"#11201A"},reportContent:{paddingHorizontal:16,paddingTop:24,paddingBottom:30,backgroundColor:"#F2F7F4",gap:12},reportTitle:{fontFamily:"RobotoBold",fontSize:24,fontWeight:"700",color:"#11201A"},reportSubtitle:{fontFamily:"Roboto",fontSize:14,color:"#5F6B66",marginBottom:5},reportChoices:{gap:12},reportChoice:{minHeight:62,backgroundColor:"#fff",borderRadius:16,borderWidth:1,borderColor:"#e0e9e3",paddingHorizontal:12,paddingVertical:10,flexDirection:"row",alignItems:"center",gap:12,shadowColor:"#173c2a",shadowOpacity:0.05,shadowRadius:5,elevation:1},reportChoiceSelected:{borderColor:"#008751",backgroundColor:"#edf8f1",borderWidth:1.5},reportChoiceIcon:{width:40,height:40,borderRadius:12,backgroundColor:"#E6F4EC",alignItems:"center",justifyContent:"center"},reportChoiceIconSelected:{backgroundColor:"#d8f0e1"},reportChoiceLabel:{fontFamily:"RobotoBold",fontSize:15,fontWeight:"700",color:"#193026",flex:1},reportNote:{minHeight:100,borderRadius:14,borderWidth:1,borderColor:"#dce7df",backgroundColor:"#fff",padding:14,fontFamily:"Roboto",fontSize:14,color:"#193026",marginTop:3},reportPhotoButton:{minHeight:48,borderWidth:1.3,borderColor:"#008751",borderRadius:13,backgroundColor:"#fff",flexDirection:"row",alignItems:"center",justifyContent:"center",gap:9},reportPhotoText:{fontFamily:"RobotoBold",fontSize:14,fontWeight:"700",color:"#008751"},reportPhotoPreview:{backgroundColor:"#fff",borderRadius:13,borderWidth:1,borderColor:"#dce7df",padding:9,flexDirection:"row",alignItems:"center",gap:10},reportPhotoImage:{width:58,height:58,borderRadius:9,backgroundColor:"#e8eee9"},reportPhotoName:{fontFamily:"RobotoBold",fontSize:12,color:"#193026"},reportHint:{fontFamily:"Roboto",fontSize:12,color:"#68776e"},reportWarning:{backgroundColor:"#fff5df",borderRadius:12,padding:13,flexDirection:"row",alignItems:"center",gap:9,marginTop:3},reportWarningText:{fontFamily:"Roboto",fontSize:13,color:"#76551d",flex:1},reportSubmit:{minHeight:52,backgroundColor:"#008751",borderRadius:14,alignItems:"center",justifyContent:"center",marginTop:4},reportSubmitDisabled:{backgroundColor:"#6DB99A"},reportSubmitText:{fontFamily:"RobotoBold",fontSize:15,fontWeight:"700",color:"#fff"},reportUnitPrompt:{minHeight:48,backgroundColor:"#fff",borderWidth:1,borderColor:"#dce7df",borderRadius:13,paddingHorizontal:13,flexDirection:"row",alignItems:"center",gap:9},reportUnitPromptText:{fontFamily:"RobotoBold",fontSize:13,color:"#008751",flex:1},reportLoading:{flexDirection:"row",alignItems:"center",gap:9,paddingVertical:8},reportError:{backgroundColor:"#fff0f0",borderRadius:12,padding:12},reportErrorText:{fontFamily:"Roboto",fontSize:12,color:"#a33b3b"},reportSuccess:{backgroundColor:"#e6f4ec",borderRadius:12,padding:12,flexDirection:"row",alignItems:"center",gap:9},reportSuccessText:{fontFamily:"Roboto",fontSize:12,color:"#24543a",flex:1},hero:{backgroundColor:"#0d1d36",borderRadius:25,padding:22,overflow:"hidden"},eyebrow:{color:"#9fb2c9",fontSize:12,fontFamily: "RobotoBold", fontWeight:"700"},heroTitle:{color:"#fff",fontSize:30,fontFamily: "RobotoBold", fontWeight:"900",lineHeight:35,marginTop:10},heroCopy:{color:"#c3cedb",fontSize:13,lineHeight:20,marginTop:9,maxWidth:280},heroLine:{flexDirection:"row",alignItems:"center",gap:8,marginTop:22},liveDot:{width:7,height:7,borderRadius:5,backgroundColor:"#25b7a2"},liveText:{fontSize:9,fontFamily: "RobotoBold", fontWeight:"900",letterSpacing:1,color:"#a8dcd5"},sectionHead:{flexDirection:"row",alignItems:"center",justifyContent:"space-between",marginTop:5},sectionTitle:{fontFamily:"RobotoBold",fontSize:12,fontWeight:"700",letterSpacing:0.5,textTransform:"uppercase",color:"#55655E"},muted:{fontSize:11,color:"#788598"},card:{backgroundColor:"#fff",borderRadius:20,padding:17,borderWidth:1,borderColor:"#e8edf2"},metricRow:{flexDirection:"row",gap:10},metric:{flex:1,backgroundColor:"#f5f7fa",borderRadius:15,padding:13},metricValue:{fontSize:21,fontFamily: "RobotoBold", fontWeight:"900",color:"#12233d"},metricLabel:{fontSize:10,color:"#748196",marginTop:4},coverageHead:{flexDirection:"row",alignItems:"center",justifyContent:"space-between",marginTop:17},coverageValue:{fontSize:16,fontFamily: "RobotoBold", fontWeight:"900",color:"#008751"},track:{height:7,borderRadius:9,backgroundColor:"#e8edf2",overflow:"hidden",marginTop:8},fill:{height:7,borderRadius:9,backgroundColor:"#168477"},smallMuted:{fontSize:10,color:"#8a95a5",marginTop:8},quickGrid:{gap:9},action:{backgroundColor:"#fff",borderRadius:16,borderWidth:1,borderColor:"#e8edf2",padding:13,flexDirection:"row",alignItems:"center",gap:12},actionIcon:{width:39,height:39,borderRadius:13,backgroundColor:"#008751",alignItems:"center",justifyContent:"center"},actionTitle:{flex:1,fontSize:13,fontFamily: "RobotoBold", fontWeight:"800",color:"#12233d"},partyRow:{flexDirection:"row",alignItems:"center",gap:9,paddingVertical:9,borderBottomWidth:1,borderBottomColor:"#f0f2f5"},partyDot:{width:9,height:9,borderRadius:5},partyName:{flex:1,fontSize:12,fontFamily: "RobotoBold", fontWeight:"700",color:"#25344a"},partyVotes:{fontSize:12,fontFamily: "RobotoBold", fontWeight:"800",color:"#25344a"},notice:{flexDirection:"row",gap:9,alignItems:"flex-start",padding:13,backgroundColor:"#eaf5f3",borderRadius:14},noticeText:{flex:1,fontSize:10,lineHeight:16,color:"#526c69"},nav:{minHeight:78,backgroundColor:"#ffffff",borderTopWidth:1,borderTopColor:"#e5eae7",flexDirection:"row",justifyContent:"space-around",alignItems:"flex-start",paddingTop:7,paddingBottom:4},navItem:{flex:1,minHeight:56,alignItems:"center",justifyContent:"flex-start",gap:4},navSubmitItem:{marginTop:-23},navSubmitCircle:{width:54,height:54,borderRadius:27,backgroundColor:"#127267",alignItems:"center",justifyContent:"center",borderWidth:3,borderColor:"#ffffff",elevation:7,shadowColor:"#132440",shadowOpacity:0.22,shadowRadius:7,shadowOffset:{width:0,height:3}},navSubmitDisabled:{backgroundColor:"#839A9A"},navOpens:{fontSize:8,lineHeight:10,fontFamily:"RobotoBold",fontWeight:"700",color:"#8490a1",textAlign:"center"},navLabel:{fontSize:10,fontFamily: "RobotoBold", fontWeight:"700",color:"#8490a1"},navActive:{color:"#127267"},pageHeader:{paddingBottom:12,paddingHorizontal:18,flexDirection:"row",alignItems:"center",gap:13,borderBottomWidth:1,borderBottomColor:"#e5eae7",backgroundColor:"#ffffff",position:"relative"},pageBack:{width:40,height:40,alignItems:"center",justifyContent:"center",borderRadius:20,borderWidth:1,borderColor:"#e2e8ee",backgroundColor:"#ffffff"},pageBackDark:{backgroundColor:"#172235",borderColor:"#29384d"},pageHeaderTitle:{fontFamily:"RobotoBold",fontSize:16,fontWeight:"700",letterSpacing:0,color:"#11201A",flex:1},headerAccent:{position:"absolute",left:18,bottom:0,width:54,height:3,borderRadius:3,backgroundColor:"#008751"},pageTitle:{fontFamily:"RobotoBold",fontSize:16,fontWeight:"700",letterSpacing:0,color:"#11201A",marginTop:5},pageCopy:{fontFamily:"Roboto",fontSize:14,lineHeight:20,fontWeight:"400",color:"#5F6B66",marginTop:0,marginBottom:12},loading:{minHeight:130,alignItems:"center",justifyContent:"center",gap:12},error:{backgroundColor:"#fff0f0",borderRadius:15,padding:16},errorText:{fontSize:12,color:"#a33b3b"},retry:{fontSize:12,fontFamily: "RobotoBold", fontWeight:"900",color:"#008751",marginTop:10},search:{backgroundColor:"#fff",borderWidth:1,borderColor:"#dfe5ec",borderRadius:13,paddingHorizontal:14,paddingVertical:13,color:"#12233d",fontSize:13},lgaCard:{backgroundColor:"#fff",borderWidth:1,borderColor:"#e8edf2",borderRadius:15,padding:15,flexDirection:"row",alignItems:"center",gap:12},lgaName:{fontSize:13,fontFamily: "RobotoBold", fontWeight:"900",color:"#12233d"},fieldLabel:{fontSize:11,fontFamily: "RobotoBold", fontWeight:"800",color:"#526176",marginTop:14,marginBottom:6},field:{borderWidth:1,borderColor:"#dfe5ec",borderRadius:12,paddingHorizontal:13,paddingVertical:12,color:"#12233d",fontSize:14,backgroundColor:"#fff"},select:{borderWidth:1,borderColor:"#dfe5ec",borderRadius:12,padding:14,flexDirection:"row",alignItems:"center",marginTop:6,backgroundColor:"#fff"},primaryButton:{backgroundColor:"#008751",padding:14,borderRadius:12,alignItems:"center",marginTop:14,flex:1},primaryText:{color:"#fff",fontFamily: "RobotoBold", fontWeight:"900",fontSize:13},secondaryButton:{backgroundColor:"#008751",padding:13,borderRadius:12,alignItems:"center",marginTop:12},secondaryText:{color:"#ffffff",fontFamily: "RobotoBold", fontWeight:"800",fontSize:13},buttonRow:{flexDirection:"row",gap:10,marginTop:12},mediaActions:{flexDirection:"row",gap:10,marginTop:12},photoPreview:{width:"100%",height:260,marginTop:15,backgroundColor:"#eef1f5",borderRadius:12},stepHead:{flexDirection:"row",justifyContent:"space-between",marginVertical:5},stepDot:{width:31,height:31,borderRadius:16,backgroundColor:"#e1e6ed",alignItems:"center",justifyContent:"center"},stepDone:{backgroundColor:"#008751"},stepNumber:{fontFamily: "RobotoBold", fontWeight:"900",color:"#657386"},summary:{backgroundColor:"#f5f7fa",padding:14,borderRadius:12,marginVertical:12},cardInset:{padding:12,backgroundColor:"#f5f7fa",borderRadius:12,marginTop:15},modalShade:{flex:1,backgroundColor:"#0008",justifyContent:"flex-end"},modalSheet:{backgroundColor:"#fff",padding:20,borderTopLeftRadius:22,borderTopRightRadius:22},option:{paddingVertical:15,borderBottomWidth:1,borderBottomColor:"#edf0f4",flexDirection:"row",justifyContent:"space-between",alignItems:"center"},optionText:{fontSize:14,color:"#22334b"},success:{backgroundColor:"#eaf5f3",padding:13,borderRadius:12,flexDirection:"row",gap:9,alignItems:"center"},updateShade:{flex:1,backgroundColor:"rgba(5,13,27,0.72)",justifyContent:"center",alignItems:"center",padding:24},updateCard:{width:"100%",maxWidth:420,backgroundColor:"#fff",borderRadius:24,padding:24,alignItems:"center",shadowColor:"#000",shadowOpacity:0.2,shadowRadius:24,elevation:12},updateIcon:{width:58,height:58,borderRadius:20,backgroundColor:"#eaf5f3",alignItems:"center",justifyContent:"center",marginBottom:16},updateTitle:{fontSize:22,fontFamily: "RobotoBold", fontWeight:"900",color:"#12233d",textAlign:"center"},updateCopy:{fontSize:13,lineHeight:20,color:"#68778b",textAlign:"center",marginTop:10,marginBottom:12},updatePrimary:{width:"100%",minHeight:48,backgroundColor:"#008751",borderRadius:13,alignItems:"center",justifyContent:"center",marginTop:12},updatePrimaryText:{fontSize:14,fontFamily: "RobotoBold", fontWeight:"900",color:"#fff"},updateLater:{width:"100%",minHeight:46,padding:13,alignItems:"center",justifyContent:"center",marginTop:8,borderRadius:13,borderWidth:1,borderColor:"#cbd5e1"},updateLaterText:{fontSize:13,fontFamily: "RobotoBold", fontWeight:"800",color:"#64748b"}
});