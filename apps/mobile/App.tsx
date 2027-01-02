import ResultNotice from "./src/ResultNotice";
import { pretty } from "./src/names";
import { C } from "./src/brand";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Results from "./src/Results";
import Alerts, { type Alert as InAppAlert } from "./src/Alerts";
import AlertDetail, { INEC_KINDS } from "./src/AlertDetail";
import { onPushTap, registerForPush, setAdminAlerts, setAgentAlerts } from "./src/push";
import { useFonts, Roboto_400Regular, Roboto_700Bold } from "@expo-google-fonts/roboto";
import { ActivityIndicator, Animated, AppState, BackHandler, LayoutAnimation, Linking, Platform, Image, Modal, Pressable, Share, SafeAreaView, ScrollView, StatusBar, StyleSheet, UIManager, View } from "react-native";
import { DialogHost, showDialog } from "./src/dialog";
import { Text, TextInput } from "./src/text";
import * as ImagePicker from "expo-image-picker";
import { Feather } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { AppIcon } from "./src/ui";
import * as Updates from "expo-updates";
import SignIn from "./src/SignIn";
import FirstLogin from "./src/FirstLogin";
import AdminHome from "./src/AdminHome";
import AgentProfile from "./src/AgentProfile";
import GeographyScreens, { type Place } from "./src/Geography";
import SubmitResult from "./src/SubmitResult";
import { flush } from "./src/outbox";
import Home from "./src/Home";
import Community from "./src/Community";
import LocationFinder from "./src/LocationFinder";
import { GOVERNORSHIP_candidates, PRESIDENTIAL_candidates } from "../../frontend/src/constants/electionCandidates";
import { promptNewApk } from "./src/apkUpdate";
import { PARTY_COLORS } from "../../frontend/src/constants/partyColors";
import { partyLogoUrls } from "./src/partyLogoUrls";

const API = process.env.EXPO_PUBLIC_API_URL || "https://dumo-network.vercel.app";

// The phone does not reliably keep the sign-in cookie after the app is closed,
// so the app also saves the renewal key itself until the agent or admin signs out.
const REFRESH_KEY = "polleye.session.refresh.v1";
const saveSession = async (token?: string) => { if (token) { try { await AsyncStorage.setItem(REFRESH_KEY, token); } catch {} } };
const forgetSession = async () => { try { await AsyncStorage.removeItem(REFRESH_KEY); } catch {} };
const refreshRequest = async () => {
  const saved = await AsyncStorage.getItem(REFRESH_KEY).catch(() => null);
  return fetch(API + "/api/auth/refresh", { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: saved ? JSON.stringify({ refresh_token: saved }) : undefined });
};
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
  // The welcome screen is for first-time users (and after an agent or admin signs out).
  const [firstRun,setFirstRun] = useState(true);
  const [hasPollingUnit,setHasPollingUnit] = useState(false);
  const [onboardingReady,setOnboardingReady] = useState(false);
  const [onboardingStep,setOnboardingStep] = useState<"choice"|"locate">("choice");
  useEffect(()=>{let active=true;Promise.all([AsyncStorage.getItem("polleye.community.polling-unit.v1"),AsyncStorage.getItem("polleye.guest.home-session.v1"),AsyncStorage.getItem(REFRESH_KEY)]).then(([raw,guest,session])=>{let valid=false;try{const u=raw?JSON.parse(raw):null;valid=!!u&&Number.isFinite(Number(u.id))&&!!u.code&&!!u.name&&!!u.lga&&!!u.ward;}catch{}if(active){setHasPollingUnit(valid);setFirstRun(!valid&&guest!=="true"&&!session);}}).catch(()=>{if(active){setHasPollingUnit(false);setFirstRun(true);}}).finally(()=>{if(active)setOnboardingReady(true);});return()=>{active=false;};},[]);
  const [previousTab,setPreviousTab] = useState<Tab>("Home");
  // True when the polling-unit finder was opened from inside the app, so Back returns there.
  const [askedInApp,setAskedInApp] = useState(false);
  const navigateTab = (next:Tab) => {
    // Reports are tied to a polling unit too; only the admin may open Report without one.
    if((next==="Submit"||next==="Report")&&!adminToken&&!hasPollingUnit){
      showDialog("Polling Unit Needed","Choose your polling unit to use "+(next==="Submit"?"Submit Result":"Report Incident")+".",[{text:"Not Now",style:"cancel"},{text:"Choose Unit",onPress:()=>{setAskedInApp(true);setFirstRun(true);setOnboardingStep("locate");}}]);
      return;
    }
    if(next!==tab)setPreviousTab(tab); setTab(next);
  };
  const [darkMode,setDarkMode] = useState(false);
  useEffect(()=>{void promptNewApk();},[]);
  // Send any result sheets saved while offline: at start, on return to the app and every minute.
  useEffect(()=>{void flush(API);const timer=setInterval(()=>void flush(API),60000);const sub=AppState.addEventListener("change",state=>{if(state==="active")void flush(API);});return()=>{clearInterval(timer);sub.remove();};},[]);
  const [notificationsOpen,setNotificationsOpen] = useState(false);
  const [data,setData] = useState<Overview|null>(null);
  const [loading,setLoading] = useState(true);
  // Show the last election seen at once, until fresh figures arrive.
  useEffect(()=>{void AsyncStorage.getItem("polleye.overview.v1").then(raw=>{if(raw)setData(current=>current??JSON.parse(raw) as Overview);}).catch(()=>{});},[]);
  const [refreshing,setRefreshing] = useState(false);
  const [error,setError] = useState("");
  const [query,setQuery] = useState("");
  const [resultsLga,setResultsLga] = useState("");
  useEffect(()=>{if(tab!=="Results")setResultsLga("");},[tab]);
  const [signingIn,setSigningIn] = useState(false);
  const [workspace,setWorkspace] = useState(false);
  const [agentToken,setAgentToken] = useState<string|null>(null);
  const [adminToken,setAdminToken] = useState<string|null>(null);
  const [adminDashboard,setAdminDashboard] = useState(false);
  const [firstLogin,setFirstLogin] = useState<{token:string;email:string}|null>(null);
  const [adminStart,setAdminStart] = useState<"results"|"incidents"|"agents"|"activity"|"chat"|"irev"|null>(null);
  const [agentChat,setAgentChat] = useState(false);
  const [chatOpen,setChatOpen] = useState(false);
  const [place,setPlace] = useState<Place|null>(null);
  const openWorkspace = async (session?: { access_token?: string; refresh_token?: string }): Promise<"admin"|void> => {
    await saveSession(session?.refresh_token);
    if(session?.access_token){
      try{const profile=await fetch(API+"/api/auth/me",{headers:{Authorization:"Bearer "+session.access_token,Accept:"application/json"}});if(profile.ok){const user=await profile.json();if(user.must_change_password){setFirstLogin({token:session.access_token,email:user.email||""});setSigningIn(false);return;}if(user.role==="admin"){setAdminToken(session.access_token);setAgentToken(null);setSigningIn(false);setWorkspace(false);setFirstRun(false);setTab("Home");setAdminDashboard(true);return "admin";}}}catch{}
    }
    setAdminToken(null);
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
          setHasPollingUnit(true);
        } else {
          await AsyncStorage.removeItem("polleye.agent.assigned-units.v1");
        }
      } catch (error) {
        showDialog("Assignments unavailable", error instanceof Error ? error.message : "Please try again.");
        setSigningIn(true);
        return;
      }
    }
    setFirstRun(false);
    setTab("Home");
    setWorkspace(false);
  };
  // Signing out forgets the agent's polling unit and returns to the "agent or not" screen.
  // While an administrator is signed in, this phone also receives admin alerts.
  useEffect(()=>{
    if(!adminToken)return;
    void (async()=>{
      let device=await AsyncStorage.getItem("polleye.community.device-id.v1");
      if(!device){device="guest-"+Date.now().toString(36)+"-"+Math.random().toString(36).slice(2,12);await AsyncStorage.setItem("polleye.community.device-id.v1",device);}
      // Keep this phone's polling unit, so its local alerts are not lost.
      let unitId:number|undefined;
      try{const unit=JSON.parse(await AsyncStorage.getItem("polleye.community.polling-unit.v1")||"null");if(unit&&Number.isFinite(Number(unit.id)))unitId=Number(unit.id);}catch{}
      if(await registerForPush(API,device,unitId))await setAdminAlerts(API,device,adminToken,true);
    })();
  },[adminToken]);
  const signOutAdmin = async () => { const device=await AsyncStorage.getItem("polleye.community.device-id.v1"); if(device&&adminToken)await setAdminAlerts(API,device,adminToken,false); await forgetSession(); try{await fetch(API+"/api/auth/logout",{method:"POST",credentials:"include"});}catch{} setAdminToken(null);setAgentToken(null);setSigningIn(false);setWorkspace(false);setPlace(null);setTab("Home");setAskedInApp(false);setFirstRun(true);setOnboardingStep("choice"); };
  // While an agent is signed in, this phone also receives the admin's chat replies.
  useEffect(()=>{
    if(!agentToken)return;
    void (async()=>{
      const device=await AsyncStorage.getItem("polleye.community.device-id.v1")||"guest-"+Date.now().toString(36)+"-"+Math.random().toString(36).slice(2,12);
      await AsyncStorage.setItem("polleye.community.device-id.v1",device);
      let unitId:number|undefined;
      try{const unit=JSON.parse(await AsyncStorage.getItem("polleye.community.polling-unit.v1")||"null");if(unit&&Number.isFinite(Number(unit.id)))unitId=Number(unit.id);}catch{}
      if(await registerForPush(API,device,unitId))await setAgentAlerts(API,device,agentToken,true);
    })();
  },[agentToken]);
  const unlinkAgentAlerts = async () => { const device=await AsyncStorage.getItem("polleye.community.device-id.v1"); if(device&&agentToken)await setAgentAlerts(API,device,agentToken,false); };
  const signOutAgent = async () => {
    // End the saved session too, so reopening the app does not sign the agent back in.
    await forgetSession();
    try{await fetch(API+"/api/auth/logout",{method:"POST",credentials:"include"});}catch{}
    try { await AsyncStorage.multiRemove(["polleye.agent.assigned-units.v1","polleye.community.polling-unit.v1","polleye.guest.home-session.v1"]); } catch {}
    setWorkspace(false); setSigningIn(false); setAgentToken(null);
    setPlace(null); setChatOpen(false); setTab("Home"); setPreviousTab("Home");
    setHasPollingUnit(false); setAskedInApp(false); setOnboardingStep("choice"); setFirstRun(true);
  };
  const closeAccount = () => { setSigningIn(false); setWorkspace(false); setAgentToken(null); };
  // The sign-in is saved for 30 days, but each access key lasts 30 minutes. Pick the
  // sign-in up again when the app opens, and renew the key while it stays open.
  const renewSession = useCallback(async () => {
    try {
      const renewed = await refreshRequest();
      if(renewed.status===401){
        await forgetSession();setAdminToken(null);setAgentToken(null);setAdminDashboard(false);return;}
      if(!renewed.ok)return;
      const next=await renewed.json();
      await saveSession(next.refresh_token);
      const token:string=next.access_token;
      const profile=await fetch(API+"/api/auth/me",{headers:{Authorization:"Bearer "+token,Accept:"application/json"}});
      if(!profile.ok)return;
      const user=await profile.json();
      if(user.must_change_password){setAdminToken(null);setAgentToken(null);setFirstLogin({token,email:user.email||""});return;}
      const admin=user.role==="admin";
      setAdminToken(admin?token:null);setAgentToken(admin?null:token);
      setFirstRun(false);
    } catch {/* No connection: try again later. */}
  },[]);
  useEffect(()=>{if(onboardingReady)void renewSession();},[onboardingReady,renewSession]);
  const signedIn=!!(adminToken||agentToken);
  useEffect(()=>{
    const timer=signedIn?setInterval(()=>void renewSession(),20*60*1000):undefined;
    // Also try again when the app is reopened, in case the server could not be reached earlier.
    const subscription=AppState.addEventListener("change",state=>{if(state==="active")void AsyncStorage.getItem(REFRESH_KEY).then(saved=>{if(saved||signedIn)void renewSession();});});
    return()=>{if(timer)clearInterval(timer);subscription.remove();};
  },[signedIn,renewSession]);
  // Already signed in goes straight to the dashboard; otherwise show the app's sign-in screen.
  const openAccount = async () => {
    if (adminToken) { setSigningIn(false); setWorkspace(false); setPlace(null); setTab("Account"); return; }
    if (agentToken) { setSigningIn(false); setWorkspace(true); return; }
    try {
      const renewed = await refreshRequest();
      if(renewed.ok){const session=await renewed.json();const role=await openWorkspace(session);if(role!=="admin")setWorkspace(true);return;}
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
    try { const response = await fetch(API+"/api/public/election-overview",{headers:{Accept:"application/json"}}); if(!response.ok) throw new Error("Live figures are temporarily unavailable."); const next = await response.json() as Overview; setData(next); setError(""); void AsyncStorage.setItem("polleye.overview.v1", JSON.stringify(next)).catch(() => {}); }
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
  const [alertDetail,setAlertDetail]=useState<InAppAlert|null>(null);
  const [resultLink,setResultLink]=useState("");
  // INEC pushes open their own screen; anything else opens the list.
  useEffect(()=>onPushTap(data=>{const section=data.kind==="admin_unit"?"activity":data.kind==="admin_result"||data.kind==="admin_sheet"?"results":data.kind==="admin_incident"?"incidents":data.kind==="admin_application"?"agents":data.kind==="admin_message"?"chat":data.kind==="admin_irev"?"irev":null;if(section){setAdminStart(section);setAdminDashboard(true);return;}if(data.url?.startsWith("/results?")){setResultLink(data.url);return;}if(data.kind==="agent_message"){setAgentChat(true);setNotificationsOpen(false);setPlace(null);setSigningIn(false);setWorkspace(true);return;}if(data.kind==="community"){setNotificationsOpen(false);setPlace(null);setWorkspace(false);setSigningIn(false);setTab("Community");}else if(data.title&&(INEC_KINDS.includes(data.kind??"")||data.image_url))setAlertDetail({id:0,kind:data.kind!,title:data.title,body:data.body??"",url:data.url??"",image_url:data.image_url??"",created_at:data.created_at??new Date().toISOString()});else setNotificationsOpen(true);}),[]);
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
    catch{showDialog("Update Unavailable","PollEye could not install the update right now. Please try again later.");}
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

  // The polling-unit finder keeps the same header and bottom bar as the other pages.
  const inFinder=firstRun&&onboardingStep==="locate";
  const leaveFinder=()=>{setOnboardingStep("choice");if(askedInApp){setAskedInApp(false);setFirstRun(false);}};
  useEffect(()=>{
    if(!inFinder)return;
    const back=BackHandler.addEventListener("hardwareBackPress",()=>{leaveFinder();return true;});
    return()=>back.remove();
  },[inFinder,askedInApp]);

  if (!fontsLoaded || !onboardingReady) return null;

  return <SafeAreaView style={[s.safe,darkMode&&s.darkSafe]}><StatusBar barStyle={darkMode?"light-content":"dark-content"} backgroundColor="transparent" translucent/>{!workspace&&!firstRun&&tab==="Home"&&!place&&<><StatusBar barStyle="light-content" backgroundColor={C.header}/><View style={{height:StatusBar.currentHeight??20,backgroundColor:C.header}}/></>}
    <View style={[s.body,darkMode&&s.darkBody]}>
      {!adminDashboard&&!workspace&&!chatOpen&&(inFinder||(!firstRun&&(place||tab!=="Home")))&&<View style={[s.pageHeader,{paddingTop:(StatusBar.currentHeight??20)+10},darkMode&&s.darkPageHeader]}><StatusBar barStyle="light-content"/><Pressable accessibilityRole="button" accessibilityLabel="Go back" onPress={()=>{if(inFinder)leaveFinder();else if(place)goBackPlace();else navigateTab(previousTab===tab?"Home":previousTab);}} hitSlop={8} style={({pressed})=>[s.pageBack,darkMode&&s.pageBackDark,pressed&&{opacity:0.6}]}><Feather name="arrow-left" size={21} color={darkMode?"#edf3fa":"#FFFFFF"}/></Pressable><Text style={[s.pageHeaderTitle,{color:darkMode?"#edf3fa":"#FFFFFF"}]}>{inFinder?"Find My Polling Unit":place?(place.unitId?"Unit Results":place.wardId?"Ward Results":place.lga+" results"):tab==="Results"?"Election Result":tab==="Locate"?"Find My Polling Unit":tab==="Submit"?"Submit Result":tab==="Report"?"Report a Problem":tab}</Text>{(agentToken||adminToken)&&<Pressable accessibilityRole="button" accessibilityLabel="Account" onPress={()=>void openAccount()} style={[s.roundHeader,darkMode&&{backgroundColor:"#172235",borderColor:"#29384d"}]}><Feather name="user" size={20} color={darkMode?"#edf3fa":"#FFFFFF"}/></Pressable>}<View style={s.headerAccent}/></View>}
      {adminDashboard&&adminToken?<AdminHome api={API} dark={darkMode} token={adminToken} start={adminStart} onBack={()=>{setAdminStart(null);setAdminDashboard(false);}} onSignOut={()=>void signOutAdmin()}/>:workspace?<AgentProfile api={API} dark={darkMode} token={agentToken} startChat={agentChat} onChatClosed={()=>setAgentChat(false)} onUnlink={unlinkAgentAlerts} onSubmit={()=>{setWorkspace(false);setPlace(null);navigateTab("Submit");}} onReport={()=>{setWorkspace(false);setPlace(null);navigateTab("Report");}} onCommunity={()=>{setWorkspace(false);setPlace(null);navigateTab("Community");}} onResults={()=>{setWorkspace(false);setPlace(null);navigateTab("Results");}} onBack={()=>{setWorkspace(false);setSigningIn(false)}} onSignOut={()=>void signOutAgent()}/>:<>
      {firstLogin?<FirstLogin api={API} dark={darkMode} token={firstLogin.token} email={firstLogin.email} onDone={()=>{void forgetSession();setFirstLogin(null);setSigningIn(true);showDialog("Password Changed","Sign in with your new password.");}}/>:firstRun?(onboardingStep==="choice"?<FirstRunChoice dark={darkMode} onFind={()=>setOnboardingStep("locate")} onAgent={()=>setSigningIn(true)} onGuest={()=>{void AsyncStorage.setItem("polleye.guest.home-session.v1","true");setFirstRun(false);setOnboardingStep("choice");setTab("Home");}}/>:<LocationFinder api={API} dark={darkMode} onAgentSignIn={agentToken||adminToken?undefined:()=>setSigningIn(true)} onSaved={()=>{void AsyncStorage.removeItem("polleye.guest.home-session.v1");setHasPollingUnit(true);setAskedInApp(false);setFirstRun(false);setOnboardingStep("choice");setTab("Home");}}/>):<>
      {place?<GeographyScreens api={API} dark={darkMode} electionId={data?.election?.id} electionName={data?.election?.name} place={place} onChange={setPlace} onBack={goBackPlace}/>:<>
      {tab==="Home"&&<Home isAdmin={!!adminToken} header={<View style={[s.topbar,{paddingTop:12}]}><Image source={require("./assets/polleye-header.png")} style={s.headerLogo} resizeMode="contain"/><View style={{flex:1}}/>{(agentToken||adminToken)&&<Pressable accessibilityRole="button" accessibilityLabel="Account" onPress={()=>void openAccount()} hitSlop={4} style={({pressed})=>[s.roundHeader,pressed&&s.roundHeaderPressed]}><Feather name="user" size={18} color="#ffffff"/></Pressable>}<Pressable accessibilityLabel={darkMode?"Switch to light mode":"Switch to dark mode"} onPress={()=>setDarkMode(v=>!v)} hitSlop={4} style={({pressed})=>[s.roundHeader,pressed&&s.roundHeaderPressed]}><Feather name={darkMode?"sun":"moon"} size={18} color="#ffffff"/></Pressable><Pressable accessibilityLabel="Notifications" onPress={()=>{setNotificationsOpen(true);void markNotificationsRead();}} hitSlop={4} style={({pressed})=>[s.roundHeader,pressed&&s.roundHeaderPressed]}><Feather name="bell" size={18} color="#ffffff"/>{(updateAvailable||unreadNotifications>0)&&<View style={s.notificationDot}/>}</Pressable></View>} api={API} dark={darkMode} data={data} loading={loading} error={error} refreshing={refreshing} onRefresh={()=>void refreshHome()} onRetry={()=>void load()} onSubmit={()=>navigateTab("Submit")} onReport={()=>navigateTab("Report")} onResults={()=>navigateTab("Results")} onScope={scope=>{if(scope==="state"){setPlace(null);setTab("Results");return;}void (async()=>{try{const raw=await (await import("@react-native-async-storage/async-storage")).default.getItem("polleye.community.polling-unit.v1");if(!raw){setPlace(null);navigateTab("Locate");return;}const selected=JSON.parse(raw) as {id:number;lga:string;ward:string};if(!selected||!selected.lga||!selected.ward||!selected.id){setPlace(null);navigateTab("Locate");return;}const r=await fetch(API+"/api/public/lga-geography?"+new URLSearchParams({lga:selected.lga,...(data?.election?.id?{election_id:String(data.election.id)}:{})}));if(!r.ok)throw new Error("Could not load your selected area.");const geo=await r.json();const wards=Array.isArray(geo.wards)?geo.wards:[];const normalize=(value:any)=>String(value??"").trim().toLowerCase().replace(/[^a-z0-9]/g,"");const ward=wards.find((w:any)=>normalize(w.name)===normalize(selected.ward));if(scope==="unit"){const code=normalize((selected as any).code);const inWard=ward?.units?.find((u:any)=>code&&normalize(u.code)===code)||ward?.units?.find((u:any)=>Number(u.id)===Number(selected.id));const match=inWard?{ward,unit:inWard}:wards.reduce((found:any,w:any)=>found||({unit:w.units?.find((u:any)=>code&&normalize(u.code)===code),ward:w}),null);if(!match?.unit||!match.ward)throw new Error("Your saved polling unit could not be matched to the current ward register. Please select your polling unit again.");setPlace({lga:selected.lga,wardId:match.ward.id,unitId:match.unit.id});return;}if(!ward)throw new Error("Your selected ward could not be found.");setPlace({lga:selected.lga,wardId:ward.id});}catch(e){setPlace(null);navigateTab("Locate");}})();}} onOpenLga={lga=>{setResultsLga(lga);setQuery("");navigateTab("Results");}} onLocate={()=>navigateTab("Locate")} onAlerts={()=>setNotificationsOpen(true)}/>}
      {tab==="Account"&&<ScrollView contentContainerStyle={{padding:18,gap:12}}><Text style={{fontSize:24,fontWeight:"700",color:darkMode?"#edf3fa":C.header}}>Account</Text>{adminToken?<><View style={{padding:16,borderRadius:16,backgroundColor:darkMode?"#172235":"#fff",borderWidth:1,borderColor:darkMode?"#29384d":"#D6DDE4"}}><View style={{flexDirection:"row",alignItems:"center",gap:10}}><Feather name="shield" size={22} color={C.primary}/><View style={{flex:1}}><Text style={{fontSize:16,fontWeight:"700",color:darkMode?"#edf3fa":C.header}}>Administrator</Text><Text style={{fontSize:12,color:darkMode?"#aab8ca":"#64748b",marginTop:3}}>Mobile admin tools are available only to your admin account.</Text></View></View><Pressable onPress={()=>setAdminDashboard(true)} style={{marginTop:16,minHeight:48,borderRadius:11,backgroundColor:C.primary,flexDirection:"row",alignItems:"center",justifyContent:"center",gap:8}}><Feather name="grid" size={17} color="#fff"/><Text style={{color:"#fff",fontWeight:"700"}}>Open Admin Dashboard</Text></Pressable></View><Pressable onPress={()=>void signOutAdmin()} style={{padding:15,borderRadius:12,backgroundColor:darkMode?"#172235":"#fff",flexDirection:"row",alignItems:"center",gap:10}}><Feather name="log-out" size={18} color="#b4303e"/><Text style={{color:"#b4303e",fontWeight:"700"}}>Sign out</Text></Pressable></>:<Text style={{color:darkMode?"#aab8ca":"#64748b"}}>Sign in to access your account.</Text>}</ScrollView>}
       {tab==="Community"&&<Community api={API} dark={darkMode} token={agentToken} adminToken={adminToken} onRoom={setChatOpen} onUnit={()=>setHasPollingUnit(true)}/>}
      {tab==="Results"&&<Results api={API} dark={darkMode} data={data} loading={loading} error={error} parties={parties} candidateRoster={candidateRoster} lgas={lgas} query={query} setQuery={setQuery} initialLga={resultsLga} onRetry={()=>void load()}/>}
      {tab==="Submit"&&<SubmitResult api={API} dark={darkMode} adminToken={adminToken} agentToken={agentToken} onLocate={()=>navigateTab("Locate")}/>}
      {tab==="Locate"&&<LocationFinder api={API} dark={darkMode} onAgentSignIn={agentToken||adminToken?undefined:()=>void openAccount()}/>}
      {tab==="Report"&&<ReportScreen dark={darkMode} onLocate={()=>navigateTab("Locate")}/>}
      </>}
      </>}
      {!adminDashboard&&!chatOpen&&(!firstRun||inFinder)&&<View style={[s.nav,darkMode&&s.darkNav]}>{NAV.map(item=>{const active=!inFinder&&tab===item.key;return <Pressable key={item.key} accessibilityRole="button" accessibilityLabel={item.key==="Submit"?"Submit Result":item.key} accessibilityState={{selected:active}} onPress={()=>{setSigningIn(false);setWorkspace(false);setPlace(null);if(inFinder){void AsyncStorage.setItem("polleye.guest.home-session.v1","true");setFirstRun(false);setAskedInApp(false);setOnboardingStep("choice");}navigateTab(item.key)}} style={[s.navItem,item.key==="Submit"&&s.navSubmitItem]}>{item.key==="Submit"?<View style={s.navSubmitCircle}><Feather name="plus" size={25} color="#FFFFFF"/></View>:<Feather name={item.icon} size={21} color={item.key==="Report"?"#B4303E":active?(darkMode?C.primary:C.primary):"#5B6B73"}/>}<Text style={[s.navLabel,active&&s.navActive,darkMode&&s.darkNavLabel,item.key==="Report"&&{color:"#B4303E"},item.key==="Submit"&&{color:darkMode?C.primary:C.primary}]}>{item.key}</Text></Pressable>})}</View>}
      </>}
    </View>
    {signingIn&&!firstLogin&&<SignIn api={API} dark={darkMode} onSignedIn={openWorkspace} onClose={()=>setSigningIn(false)}/>}
    <Alerts api={API} visible={notificationsOpen} dark={darkMode} alerts={inAppNotifications} updateAvailable={updateAvailable} onClose={()=>setNotificationsOpen(false)} onOpen={alert=>{if(alert.url.startsWith("/results?")){setResultLink(alert.url);return;}if(INEC_KINDS.includes(alert.kind)||alert.image_url){setAlertDetail(alert);return;}if(alert.url.startsWith("https://www.inecnigeria.org/")){void Linking.openURL(alert.url);return;}const next=alert.url==="/results"?"Results":alert.url==="/community"?"Community":null;if(!next)return;setNotificationsOpen(false);setPlace(null);setWorkspace(false);setSigningIn(false);setTab(next);}}/>
    <ResultNotice api={API} dark={darkMode} link={resultLink} onClose={()=>setResultLink("")}/>
    <AlertDetail api={API} dark={darkMode} alert={alertDetail} alerts={inAppNotifications} onClose={()=>setAlertDetail(null)}/>
    <Modal visible={updateAvailable} transparent animationType="fade" onRequestClose={()=>setUpdateAvailable(false)}>
      <View style={s.updateShade}>
        <View style={[s.updateCard,darkMode&&s.darkCard]}>
          <View style={s.updateIcon}><AppIcon name="download-cloud" size={25} color={C.primary}/></View>
          <Text style={[s.updateTitle,darkMode&&s.darkText]}>Update Available</Text>
          <Text style={s.updateCopy}>A newer version of PollEye is ready. Update now to get the latest improvements and fixes.</Text>
          <Pressable disabled={updateBusy} onPress={()=>void installUpdate()} style={s.updatePrimary}>
            {updateBusy?<ActivityIndicator color="#000000"/>:<Text style={s.updatePrimaryText}>Update Now</Text>}
          </Pressable>
          <Pressable disabled={updateBusy} onPress={()=>setUpdateAvailable(false)} style={s.updateLater}><Text style={s.updateLaterText}>Later</Text></Pressable>
        </View>
      </View>
    </Modal>
    <DialogHost dark={darkMode}/>
  </SafeAreaView>;
}

type MobileCandidate = readonly [string,string,string];
function FirstRunChoice({dark,onFind,onAgent,onGuest}:{dark:boolean;onFind:()=>void;onAgent:()=>void;onGuest:()=>void}) {
  const background=dark?"#0b1220":C.background;
  const card=dark?"#172235":"#ffffff";
  const border=dark?"#29384d":"#dce8df";
  const primary=dark?"#edf3fa":C.header;
  const muted=dark?"#aab8ca":"#5F6B66";
  return <View style={{flex:1,backgroundColor:background,justifyContent:"center",padding:20}}>
    <View style={{alignItems:"center",marginBottom:28}}>
      <Image source={require("./assets/polleye-icon.png")} accessibilityLabel="PollEye" style={{width:88,height:88,borderRadius:22,marginBottom:18}}/>
      <Text style={{fontFamily:"RobotoBold",fontSize:25,color:primary,textAlign:"center"}}>Welcome to PollEye</Text>
      <Text style={{fontFamily:"Roboto",fontSize:14,lineHeight:21,color:muted,textAlign:"center",marginTop:9}}>To get started, choose how you want to continue.</Text>
    </View>
    <Pressable onPress={onFind} style={{backgroundColor:card,borderColor:C.primary,borderWidth:1.5,borderRadius:16,padding:18,flexDirection:"row",alignItems:"center",gap:14,marginBottom:13}}>
      <View style={{width:46,height:46,borderRadius:14,backgroundColor:dark?"#183d35":"#e7f5ec",alignItems:"center",justifyContent:"center"}}><Feather name="map-pin" size={22} color={C.primary}/></View>
      <View style={{flex:1}}><Text style={{fontFamily:"RobotoBold",fontSize:16,color:primary}}>Find My Polling Unit</Text><Text style={{fontFamily:"Roboto",fontSize:12,color:muted,marginTop:4}}>Select and save your polling unit to continue to the app.</Text></View>
      <Feather name="chevron-right" size={21} color={C.primary}/>
    </Pressable>
    <Pressable onPress={onAgent} style={{backgroundColor:card,borderColor:border,borderWidth:1,borderRadius:16,padding:18,flexDirection:"row",alignItems:"center",gap:14}}>
      <View style={{width:46,height:46,borderRadius:14,backgroundColor:dark?"#24334a":"#edf1f5",alignItems:"center",justifyContent:"center"}}><Feather name="shield" size={22} color={dark?"#c5d3e5":"#40536b"}/></View>
      <View style={{flex:1}}><Text style={{fontFamily:"RobotoBold",fontSize:16,color:primary}}>Registered Agent?</Text><Text style={{fontFamily:"Roboto",fontSize:12,color:muted,marginTop:4}}>Sign in to your authorised PollEye account.</Text></View>
      <Feather name="chevron-right" size={21} color={muted}/>
    </Pressable>
    <Pressable onPress={onGuest} style={{backgroundColor:dark?"#183d35":"#e7f5ec",borderRadius:16,padding:17,alignItems:"center",marginTop:13}}>
      <Text style={{fontFamily:"RobotoBold",fontSize:15,color:dark?"#d5f4e7":C.primary}}>View Live Results</Text>
      <Text style={{fontFamily:"Roboto",fontSize:12,color:muted,marginTop:4}}>Without choosing a polling unit</Text>
    </Pressable>
    <Text style={{fontFamily:"Roboto",fontSize:11,lineHeight:17,color:muted,textAlign:"center",marginTop:17}}>A polling unit is required to submit results or join a polling-unit community.</Text>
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
function Loading(){return <View style={s.loading}><ActivityIndicator color={C.primary}/><Text style={s.muted}>Loading election information…</Text></View>}
function ErrorBox({message,retry}:{message:string;retry:()=>void}){return <View style={s.error}><Text style={s.errorText}>{message}</Text><Pressable onPress={retry}><Text style={s.retry}>Try Again</Text></Pressable></View>}
function Notice(){return <View style={s.notice}><AppIcon name="shield" color={C.primary} size={17}/><Text style={s.noticeText}>PollEye displays unofficial monitoring submissions. Only INEC declares official election results.</Text></View>}
function SelectField({label,value,options,onChange,placeholder="Select"}:{label:string;value:string;options:string[];onChange:(v:string)=>void;placeholder?:string}){const [open,setOpen]=useState(false);return <><Text style={s.fieldLabel}>{label}</Text><Pressable onPress={()=>setOpen(true)} style={s.select}><Text style={{color:value?C.header:"#8994a5",fontSize:13,flex:1}}>{value||placeholder}</Text><AppIcon name="chevron-down" color="#718096" size={18}/></Pressable><Modal visible={open} transparent animationType="slide" onRequestClose={()=>setOpen(false)}><Pressable style={s.modalShade} onPress={()=>setOpen(false)}><View style={s.modalSheet}><Text style={s.sectionTitle}>{label}</Text><ScrollView style={{maxHeight:360}}>{options.map(item=><Pressable key={item} onPress={()=>{onChange(item);setOpen(false)}} style={s.option}><Text style={s.optionText}>{item}</Text>{item===value&&<AppIcon name="check" color={C.primary}/>}</Pressable>)}</ScrollView><Pressable onPress={()=>setOpen(false)} style={s.secondaryButton}><Text style={s.secondaryText}>Close</Text></Pressable></View></Pressable></Modal></>}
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
  <Text style={[s.reportSubtitle,muted]}>At {unit?[pretty(unit.name),pretty(unit.ward),unit.lga].filter(Boolean).join(", "):"your selected polling unit"}</Text>
  {!unit&&!loading&&<Pressable onPress={onLocate} style={[s.reportUnitPrompt,card]}><Feather name="map-pin" size={18} color={C.primary}/><Text style={s.reportUnitPromptText}>Select your polling unit</Text><Feather name="chevron-right" size={18} color={C.primary}/></Pressable>}
  {loading&&<View style={s.reportLoading}><ActivityIndicator color={C.primary}/><Text style={[s.reportHint,muted]}>Loading your polling unit…</Text></View>}
  {!!error&&<View style={s.reportError}><Text style={s.reportErrorText}>{error}</Text></View>}
  {!!success&&<View style={s.reportSuccess}><Feather name="check-circle" size={18} color={C.primary}/><Text style={s.reportSuccessText}>{success}</Text></View>}
  <View style={s.reportChoices}>{categories.map(item=>{
   const active=selected===item.label;
   return <Pressable key={item.label} accessibilityRole="button" accessibilityState={{selected:active}} onPress={()=>setSelected(item.label)} style={[s.reportChoice,card,active&&s.reportChoiceSelected,active&&dark&&{backgroundColor:"#153a30"}]}>
    <View style={[s.reportChoiceIcon,dark&&{backgroundColor:"#183d35"},active&&!dark&&s.reportChoiceIconSelected]}><Feather name={item.icon} size={19} color={C.primary}/></View>
    <Text style={[s.reportChoiceLabel,ink]}>{item.label.replace(/(^| )(?!(?:a|an|and|the|to|of|in|on|at|for|or) )([a-z])/g,(_,gap,letter)=>gap+letter.toUpperCase())}</Text>
    {active&&<Feather name="check-circle" size={18} color={C.primary}/>}
   </Pressable>;
  })}</View>
  <TextInput value={note} onChangeText={setNote} multiline maxLength={1500} textAlignVertical="top" placeholder="Add a note (optional). No names." placeholderTextColor="#829087" style={[s.reportNote,card,ink]}/>
  <Pressable onPress={()=>void choosePhoto()} style={[s.reportPhotoButton,dark&&{backgroundColor:"#172235"}]}><Feather name="camera" size={18} color={C.primary}/><Text style={s.reportPhotoText}>{photo?"Change Photo":"Add a Photo (optional)"}</Text></Pressable>
  {photo&&<View style={[s.reportPhotoPreview,card]}><Image source={{uri:photo.uri}} style={s.reportPhotoImage} resizeMode="cover"/><View style={{flex:1}}><Text style={[s.reportPhotoName,ink]} numberOfLines={1}>{photo.fileName||"Photo selected"}</Text><Text style={[s.reportHint,muted]}>Photo attached</Text></View><Pressable accessibilityLabel="Remove Photo" onPress={()=>setPhoto(null)}><Feather name="x-circle" size={21} color="#607168"/></Pressable></View>}
  <View style={s.reportWarning}><Feather name="alert-triangle" size={18} color="#93651b"/><Text style={s.reportWarningText}>Leave the area if you are in danger.</Text></View>
  <Pressable disabled={!selected||!unit||busy||loading} onPress={()=>void submit()} style={[s.reportSubmit,(!selected||!unit||busy||loading)&&s.reportSubmitDisabled]}><Text style={s.reportSubmitText}>{busy?"Sending report…":"Send Report"}</Text></Pressable>
 </ScrollView>;
}
function Field({label,value,onChangeText,keyboardType="default",multiline=false}:{label:string;value:string;onChangeText:(v:string)=>void;keyboardType?:"default"|"number-pad"|"phone-pad";multiline?:boolean}){return <View style={{marginTop:13}}><Text style={s.fieldLabel}>{label}</Text><TextInput value={value} onChangeText={onChangeText} keyboardType={keyboardType} multiline={multiline} textAlignVertical={multiline?"top":"center"} style={[s.field,multiline&&{height:110}]}/></View>}
function PrimaryButton({title,onPress,disabled=false}:{title:string;onPress:()=>void;disabled?:boolean}){return <Pressable disabled={disabled} onPress={onPress} style={[s.primaryButton,disabled&&{opacity:.45}]}><Text style={s.primaryText}>{title}</Text></Pressable>}
function SecondaryButton({title,onPress,disabled=false}:{title:string;onPress:()=>void;disabled?:boolean}){return <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={[s.secondaryButton,disabled&&{opacity:.45}]}><Text style={s.primaryText}>{title}</Text></Pressable>}
const s=StyleSheet.create({liveResultsCard:{padding:14,marginTop:4},liveCupGrid:{flexDirection:"row",flexWrap:"wrap",justifyContent:"space-between",rowGap:20,marginTop:18,marginBottom:18},liveCupItem:{width:"31.5%",alignItems:"center",minHeight:156},liveCupStage:{width:94,height:112,alignItems:"center",justifyContent:"center",position:"relative"},liveCupShell:{width:84,height:106,backgroundColor:"#ffffff",borderWidth:1.5,borderColor:"#dce6df",borderRadius:13,borderBottomLeftRadius:19,borderBottomRightRadius:19,overflow:"hidden",alignItems:"center",justifyContent:"flex-end"},liveCupInner:{position:"absolute",bottom:4,width:"76%",height:92,borderRadius:9,overflow:"hidden",alignSelf:"center",backgroundColor:"#f7faf8"},liveCupFill:{position:"absolute",bottom:0,left:0,right:0,borderBottomLeftRadius:8,borderBottomRightRadius:8},liveCupLogo:{position:"absolute",top:17,width:43,height:43,borderRadius:22,backgroundColor:"#ffffff",borderWidth:1,borderColor:"#e0e8e2"},liveCupLogoFallback:{position:"absolute",top:17,width:43,height:43,borderRadius:22,backgroundColor:"#ffffff",borderWidth:1,borderColor:"#e0e8e2",alignItems:"center",justifyContent:"center",padding:3},liveCupLogoFallbackText:{fontFamily:"RobotoBold",fontSize:11,color:C.header,textAlign:"center"},liveCupRank:{position:"absolute",top:0,right:0,width:23,height:23,borderRadius:12,backgroundColor:C.header,alignItems:"center",justifyContent:"center",borderWidth:2,borderColor:"#ffffff"},liveCupRankText:{fontFamily:"RobotoBold",fontSize:11,color:"#ffffff"},liveCupParty:{fontFamily:"RobotoBold",fontSize:13,fontWeight:"700",color:C.header,marginTop:5},liveCupVotes:{fontFamily:"RobotoBold",fontSize:13,fontWeight:"700",color:"#42564a",marginTop:2,fontVariant:["tabular-nums"]},liveCupMissing:{fontFamily:"Roboto",fontSize:10,color:"#8b6b2b",marginTop:2},waitingResults:{minHeight:150,alignItems:"center",justifyContent:"center",gap:10},waitingResultsText:{fontFamily:"RobotoBold",fontSize:15,fontWeight:"700",color:"#66766c"},liveSource:{fontFamily:"RobotoBold",fontSize:11,fontWeight:"700",lineHeight:16,color:"#43554a",marginTop:5},liveMeta:{fontFamily:"Roboto",fontSize:11,lineHeight:15,color:"#758279",marginTop:7},
safe:{flex:1,backgroundColor:C.background},darkSafe:{backgroundColor:"#0b1220"},darkNav:{backgroundColor:"#0b1220",borderTopColor:"#29384d"},darkNavLabel:{color:"#9fb0c8"},darkPageHeader:{backgroundColor:"#0b1220",borderBottomColor:"#29384d"},darkBody:{backgroundColor:"#0b1220"},darkContent:{backgroundColor:"#0b1220"},darkText:{color:"#edf3fa"},darkCard:{backgroundColor:"#172235",borderColor:"#29384d"},notificationShade:{flex:1,backgroundColor:"rgba(0,0,0,.55)",justifyContent:"flex-end"},notificationSheet:{backgroundColor:"#fff",padding:20,borderTopLeftRadius:24,borderTopRightRadius:24,minHeight:260},notificationHead:{flexDirection:"row",alignItems:"center",justifyContent:"space-between",marginBottom:18},notificationItem:{flexDirection:"row",alignItems:"center",gap:12,paddingVertical:16,borderTopWidth:1,borderTopColor:"#D6DDE4"},notificationEmpty:{alignItems:"center",justifyContent:"center",gap:9,paddingVertical:28},leaderParty:{fontSize:25,fontFamily: "RobotoBold", fontWeight:"700",color:C.primary,marginTop:8},leaderCandidate:{fontSize:16,fontFamily: "RobotoBold", fontWeight:"700",color:C.header,marginTop:4},leaderVotes:{fontSize:16,fontFamily: "RobotoBold", fontWeight:"700",color:C.header,marginTop:4},mapCard:{ backgroundColor:"#fff",borderRadius:20,borderWidth:1,borderColor:"#D6DDE4",padding:14,gap:12 },mapCardHead:{flexDirection:"row",alignItems:"center",gap:10},mapPreview:{height:390,borderRadius:14,backgroundColor:"#eef2f7"},mapOpen:{minHeight:42,borderRadius:12,backgroundColor:C.primary,flexDirection:"row",alignItems:"center",justifyContent:"center",gap:8},mapOpenText:{fontSize:12,fontFamily: "RobotoBold", fontWeight:"700",color:"#ffffff"},locatorCard:{ backgroundColor:"#fff",borderRadius:16,borderWidth:1,borderColor:"#D6DDE4",padding:14,flexDirection:"row",alignItems:"center",gap:10 },locatorIcon:{width:40,height:40,borderRadius:13,backgroundColor:"#eaf5f3",alignItems:"center",justifyContent:"center"},locatorButton:{backgroundColor:C.primary,paddingHorizontal:13,paddingVertical:11,borderRadius:11},locatorButtonText:{color:"#fff",fontSize:11,fontFamily: "RobotoBold", fontWeight:"700"},topbar:{backgroundColor:C.header,paddingHorizontal:18,paddingBottom:16,flexDirection:"row",alignItems:"center",gap:10},headerLogo:{width:118,height:46},roundHeader:{width:38,height:38,borderRadius:19,borderWidth:1,borderColor:"rgba(255,255,255,0.16)",alignItems:"center",justifyContent:"center"},roundHeaderPressed:{backgroundColor:"rgba(255,255,255,0.22)"},notificationDot:{position:"absolute",right:9,top:8,width:9,height:9,borderRadius:5,backgroundColor:"#f4b740",borderWidth:1.5,borderColor:C.header},brand:{color:"#000000",fontFamily: "RobotoBold", fontWeight:"700",fontSize:19,letterSpacing:.2},brandSub:{color:"#555555",fontSize:8,fontFamily: "RobotoBold", fontWeight:"700",letterSpacing:1.4,marginTop:2},refresh:{width:38,height:38,borderRadius:12,backgroundColor:"#30343b0d",alignItems:"center",justifyContent:"center"},body:{flex:1,backgroundColor:C.background},content:{padding:18,paddingTop:30,paddingBottom:28,gap:15,backgroundColor:C.background},reportContent:{paddingHorizontal:16,paddingTop:24,paddingBottom:30,backgroundColor:C.background,gap:12},reportTitle:{fontFamily:"RobotoBold",fontSize:24,fontWeight:"700",color:C.header},reportSubtitle:{fontFamily:"Roboto",fontSize:14,color:"#5F6B66",marginBottom:5},reportChoices:{gap:12},reportChoice:{ minHeight:62,backgroundColor:"#fff",borderRadius:16,borderWidth:1,borderColor:"#D6DDE4",paddingHorizontal:12,paddingVertical:10,flexDirection:"row",alignItems:"center",gap:12 },reportChoiceSelected:{borderColor:C.primary,backgroundColor:"#edf8f1",borderWidth:1.5},reportChoiceIcon:{width:40,height:40,borderRadius:12,backgroundColor:"#E6F4EC",alignItems:"center",justifyContent:"center"},reportChoiceIconSelected:{backgroundColor:"#d8f0e1"},reportChoiceLabel:{fontFamily:"RobotoBold",fontSize:14,fontWeight:"700",color:C.header,flex:1},reportNote:{ minHeight:100,borderRadius:16,borderWidth:1,borderColor:"#D6DDE4",backgroundColor:"#fff",padding:14,fontFamily:"Roboto",fontSize:14,color:C.header,marginTop:3 },reportPhotoButton:{minHeight:48,borderWidth:1,borderColor:C.primary,borderRadius:13,backgroundColor:"#fff",flexDirection:"row",alignItems:"center",justifyContent:"center",gap:9},reportPhotoText:{fontFamily:"RobotoBold",fontSize:14,fontWeight:"700",color:C.primary},reportPhotoPreview:{ backgroundColor:"#fff",borderRadius:13,borderWidth:1,borderColor:"#D6DDE4",padding:9,flexDirection:"row",alignItems:"center",gap:10 },reportPhotoImage:{width:58,height:58,borderRadius:9,backgroundColor:"#e8eee9"},reportPhotoName:{fontFamily:"RobotoBold",fontSize:12,color:C.header},reportHint:{fontFamily:"Roboto",fontSize:12,color:"#68776e"},reportWarning:{backgroundColor:"#fff5df",borderRadius:12,padding:13,flexDirection:"row",alignItems:"center",gap:9,marginTop:3},reportWarningText:{fontFamily:"Roboto",fontSize:13,color:"#76551d",flex:1},reportSubmit:{minHeight:48,backgroundColor:C.primary,borderRadius:13,alignItems:"center",justifyContent:"center",marginTop:4},reportSubmitDisabled:{opacity:0.45},reportSubmitText:{fontFamily:"RobotoBold",fontSize:14,fontWeight:"700",color:"#fff"},reportUnitPrompt:{minHeight:48,backgroundColor:"#fff",borderWidth:1,borderColor:"#D6DDE4",borderRadius:13,paddingHorizontal:13,flexDirection:"row",alignItems:"center",gap:9},reportUnitPromptText:{fontFamily:"RobotoBold",fontSize:13,color:C.primary,flex:1},reportLoading:{flexDirection:"row",alignItems:"center",gap:9,paddingVertical:8},reportError:{backgroundColor:"#fff0f0",borderRadius:12,padding:12},reportErrorText:{fontFamily:"Roboto",fontSize:12,color:"#a33b3b"},reportSuccess:{backgroundColor:"#e6f4ec",borderRadius:12,padding:12,flexDirection:"row",alignItems:"center",gap:9},reportSuccessText:{fontFamily:"Roboto",fontSize:12,color:"#24543a",flex:1},hero:{backgroundColor:"#0d1d36",borderRadius:25,padding:22,overflow:"hidden"},eyebrow:{color:"#9fb2c9",fontSize:12,fontFamily: "RobotoBold", fontWeight:"700"},heroTitle:{color:"#fff",fontSize:30,fontFamily: "RobotoBold", fontWeight:"700",lineHeight:35,marginTop:10},heroCopy:{color:"#c3cedb",fontSize:13,lineHeight:20,marginTop:9,maxWidth:280},heroLine:{flexDirection:"row",alignItems:"center",gap:8,marginTop:22},liveDot:{width:7,height:7,borderRadius:5,backgroundColor:C.primary},liveText:{fontSize:10,fontFamily: "RobotoBold", fontWeight:"700",letterSpacing:1,color:"#a8dcd5"},sectionHead:{flexDirection:"row",alignItems:"center",justifyContent:"space-between",marginTop:5},sectionTitle:{fontFamily:"RobotoBold",fontSize:12,fontWeight:"700",letterSpacing:0.5,textTransform:"uppercase",color:"#55655E"},muted:{fontSize:11,color:"#788598"},card:{ backgroundColor:"#fff",borderRadius:20,padding:17,borderWidth:1,borderColor:"#D6DDE4" },metricRow:{flexDirection:"row",gap:10},metric:{flex:1,backgroundColor:"#f5f7fa",borderRadius:15,padding:13},metricValue:{fontSize:21,fontFamily: "RobotoBold", fontWeight:"700",color:C.header},metricLabel:{fontSize:11,color:"#748196",marginTop:4},coverageHead:{flexDirection:"row",alignItems:"center",justifyContent:"space-between",marginTop:17},coverageValue:{fontSize:16,fontFamily: "RobotoBold", fontWeight:"700",color:C.primary},track:{height:7,borderRadius:9,backgroundColor:"#D6DDE4",overflow:"hidden",marginTop:8},fill:{height:7,borderRadius:9,backgroundColor:C.primary},smallMuted:{fontSize:11,color:"#8a95a5",marginTop:8},quickGrid:{gap:9},action:{ backgroundColor:"#fff",borderRadius:16,borderWidth:1,borderColor:"#D6DDE4",padding:13,flexDirection:"row",alignItems:"center",gap:12 },actionIcon:{width:39,height:39,borderRadius:13,backgroundColor:C.primary,alignItems:"center",justifyContent:"center"},actionTitle:{flex:1,fontSize:13,fontFamily: "RobotoBold", fontWeight:"700",color:C.header},partyRow:{flexDirection:"row",alignItems:"center",gap:9,paddingVertical:9,borderBottomWidth:1,borderBottomColor:"#f0f2f5"},partyDot:{width:9,height:9,borderRadius:5},partyName:{flex:1,fontSize:12,fontFamily: "RobotoBold", fontWeight:"700",color:"#25344a"},partyVotes:{fontSize:12,fontFamily: "RobotoBold", fontWeight:"700",color:"#25344a"},notice:{flexDirection:"row",gap:9,alignItems:"flex-start",padding:13,backgroundColor:"#eaf5f3",borderRadius:14},noticeText:{flex:1,fontSize:11,lineHeight:16,color:"#526c69"},nav:{minHeight:78,backgroundColor:"#ffffff",borderTopWidth:1,borderTopColor:"#e5eae7",flexDirection:"row",justifyContent:"space-around",alignItems:"flex-start",paddingTop:7,paddingBottom:4},navItem:{flex:1,minHeight:56,alignItems:"center",justifyContent:"flex-start",gap:4},navSubmitItem:{marginTop:-23},navSubmitCircle:{width:54,height:54,borderRadius:27,backgroundColor:C.primary,alignItems:"center",justifyContent:"center",borderWidth:3,borderColor:"#ffffff",elevation:7,shadowColor:C.header,shadowOpacity:0.22,shadowRadius:7,shadowOffset:{width:0,height:3}},navSubmitDisabled:{backgroundColor:"#839A9A"},navOpens:{fontSize:8,lineHeight:10,fontFamily:"RobotoBold",fontWeight:"700",color:"#8490a1",textAlign:"center"},navLabel:{fontSize:11,fontFamily: "RobotoBold", fontWeight:"700",color:"#5B6B73"},navActive:{color:C.primary},pageHeader:{paddingBottom:12,paddingHorizontal:18,flexDirection:"row",alignItems:"center",gap:13,borderBottomWidth:1,borderBottomColor:C.header,backgroundColor:C.header,position:"relative"},pageBack:{width:40,height:40,alignItems:"center",justifyContent:"center",borderRadius:20,borderWidth:1,borderColor:"rgba(255,255,255,0.16)"},pageBackDark:{backgroundColor:"#172235",borderColor:"#29384d"},pageHeaderTitle:{fontFamily:"RobotoBold",fontSize:16,fontWeight:"700",letterSpacing:0,color:C.header,flex:1},headerAccent:{position:"absolute",left:18,bottom:0,width:54,height:3,borderRadius:3,backgroundColor:C.primary},pageTitle:{fontFamily:"RobotoBold",fontSize:16,fontWeight:"700",letterSpacing:0,color:C.header,marginTop:5},pageCopy:{fontFamily:"Roboto",fontSize:14,lineHeight:20,fontWeight:"400",color:"#5F6B66",marginTop:0,marginBottom:12},loading:{minHeight:130,alignItems:"center",justifyContent:"center",gap:12},error:{backgroundColor:"#fff0f0",borderRadius:15,padding:16},errorText:{fontSize:12,color:"#a33b3b"},retry:{fontSize:12,fontFamily: "RobotoBold", fontWeight:"700",color:C.primary,marginTop:10},search:{backgroundColor:"#fff",borderWidth:1,borderColor:"#dfe5ec",borderRadius:13,paddingHorizontal:14,paddingVertical:13,color:C.header,fontSize:13},lgaCard:{backgroundColor:"#fff",borderWidth:1,borderColor:"#D6DDE4",borderRadius:15,padding:15,flexDirection:"row",alignItems:"center",gap:12},lgaName:{fontSize:13,fontFamily: "RobotoBold", fontWeight:"700",color:C.header},fieldLabel:{fontSize:11,fontFamily: "RobotoBold", fontWeight:"700",color:"#526176",marginTop:14,marginBottom:6},field:{borderWidth:1,borderColor:"#dfe5ec",borderRadius:12,paddingHorizontal:13,paddingVertical:12,color:C.header,fontSize:14,backgroundColor:"#fff"},select:{borderWidth:1,borderColor:"#dfe5ec",borderRadius:12,padding:14,flexDirection:"row",alignItems:"center",marginTop:6,backgroundColor:"#fff"},primaryButton:{backgroundColor:C.primary,padding:14,borderRadius:12,alignItems:"center",marginTop:14,flex:1},primaryText:{color:"#fff",fontFamily: "RobotoBold", fontWeight:"700",fontSize:13},secondaryButton:{backgroundColor:C.primary,padding:13,borderRadius:12,alignItems:"center",marginTop:12},secondaryText:{color:"#ffffff",fontFamily: "RobotoBold", fontWeight:"700",fontSize:13},buttonRow:{flexDirection:"row",gap:10,marginTop:12},mediaActions:{flexDirection:"row",gap:10,marginTop:12},photoPreview:{width:"100%",height:260,marginTop:15,backgroundColor:"#eef1f5",borderRadius:12},stepHead:{flexDirection:"row",justifyContent:"space-between",marginVertical:5},stepDot:{width:31,height:31,borderRadius:16,backgroundColor:"#e1e6ed",alignItems:"center",justifyContent:"center"},stepDone:{backgroundColor:C.primary},stepNumber:{fontFamily: "RobotoBold", fontWeight:"700",color:"#657386"},summary:{backgroundColor:"#f5f7fa",padding:14,borderRadius:12,marginVertical:12},cardInset:{padding:12,backgroundColor:"#f5f7fa",borderRadius:12,marginTop:15},modalShade:{flex:1,backgroundColor:"#0008",justifyContent:"flex-end"},modalSheet:{backgroundColor:"#fff",padding:20,borderTopLeftRadius:22,borderTopRightRadius:22},option:{paddingVertical:15,borderBottomWidth:1,borderBottomColor:"#edf0f4",flexDirection:"row",justifyContent:"space-between",alignItems:"center"},optionText:{fontSize:14,color:"#22334b"},success:{backgroundColor:"#eaf5f3",padding:13,borderRadius:12,flexDirection:"row",gap:9,alignItems:"center"},updateShade:{flex:1,backgroundColor:"rgba(5,13,27,0.72)",justifyContent:"center",alignItems:"center",padding:24},updateCard:{width:"100%",maxWidth:420,backgroundColor:"#fff",borderRadius:24,padding:24,alignItems:"center",shadowColor:"#000",shadowOpacity:0.2,shadowRadius:24,elevation:12},updateIcon:{width:58,height:58,borderRadius:20,backgroundColor:"#eaf5f3",alignItems:"center",justifyContent:"center",marginBottom:16},updateTitle:{fontSize:22,fontFamily: "RobotoBold", fontWeight:"700",color:C.header,textAlign:"center"},updateCopy:{fontSize:13,lineHeight:20,color:"#68778b",textAlign:"center",marginTop:10,marginBottom:12},updatePrimary:{width:"100%",minHeight:48,backgroundColor:C.primary,borderRadius:13,alignItems:"center",justifyContent:"center",marginTop:12},updatePrimaryText:{fontSize:14,fontFamily: "RobotoBold", fontWeight:"700",color:"#fff"},updateLater:{width:"100%",minHeight:46,padding:13,alignItems:"center",justifyContent:"center",marginTop:8,borderRadius:13,borderWidth:1,borderColor:"#cbd5e1"},updateLaterText:{fontSize:13,fontFamily: "RobotoBold", fontWeight:"700",color:"#64748b"}
});