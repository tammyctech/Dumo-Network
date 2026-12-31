import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Alert, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { Feather } from "@expo/vector-icons";

type User = { id:number; full_name:string; email:string; phone_number?:string|null; role:string; is_active:boolean; must_change_password?:boolean };
type Stats = {
 election?:{id:number;name:string;election_date:string}|null; total_polling_units?:number; assigned_polling_units?:number;
 unassigned_polling_units?:number; submitted_polling_units?:number; submission_coverage_percent?:number|null;
 assignment_coverage_percent?:number|null; active_flags?:number|null; open_incidents?:number|null;
 lga_progress?:Array<{lga:string;total_polling_units:number;submitted_polling_units:number;coverage_percent:number|null}>;
};
type Assignment = {assignment_id:string;election:{id:number;name:string;election_date:string};polling_unit:{id:number;code:string;name:string;lga:string;ward:string;state:string}};
type Incident = {id:number;category:string;severity:string;status:string;description:string;created_at:string;election_id:number;polling_unit_id:number|null;resolution_notes?:string|null;reporter_name?:string|null};
type ManagedUser = {id:number;full_name:string;email:string;phone_number?:string|null;role:string;is_active:boolean};
type Election = {id:number;name:string;election_date:string;state:string;is_active:boolean};
type Submission = {id:number;election:{id:number;name:string};polling_unit:{code:string;name:string;lga:string;ward:string};agent:{full_name:string};submitted_at:string;is_flagged:boolean;verification_status:string};
type SubmissionDetail = {id:number;verification_status:string;is_flagged:boolean;accredited_voters:number;valid_votes:number;rejected_votes:number;party_results:Array<{party:string;votes:number}>};
type Props = {api:string;dark:boolean;onBack:()=>void;onNavigate:(tab:"Submit"|"Report"|"Results")=>void;onLogout:()=>void};
type Screen = "overview"|"users"|"elections"|"incidents"|"profile"|"verification";
const n=(v?:number|null)=>v==null?"—":v.toLocaleString("en-NG");
const pct=(v?:number|null)=>v==null?"—":v.toFixed(1)+"%";

export default function Dashboard({api,dark,onBack,onNavigate,onLogout}:Props){
 const [user,setUser]=useState<User|null>(null),[stats,setStats]=useState<Stats|null>(null);
 const [assignments,setAssignments]=useState<Assignment[]>([]),[incidents,setIncidents]=useState<Incident[]>([]);
 const [adminUsers,setAdminUsers]=useState<ManagedUser[]>([]),[elections,setElections]=useState<Election[]>([]),[submissions,setSubmissions]=useState<Submission[]>([]),[selectedSubmission,setSelectedSubmission]=useState<SubmissionDetail|null>(null),[reviewNotes,setReviewNotes]=useState("");
 const [screen,setScreen]=useState<Screen>("overview"),[loading,setLoading]=useState(true),[refreshing,setRefreshing]=useState(false),[error,setError]=useState("");
 const [search,setSearch]=useState(""),[editing,setEditing]=useState<ManagedUser|null>(null);
 const [fullName,setFullName]=useState(""),[email,setEmail]=useState(""),[phone,setPhone]=useState("");
 const [electionName,setElectionName]=useState(""),[electionDate,setElectionDate]=useState("");
 const [currentPassword,setCurrentPassword]=useState(""),[newPassword,setNewPassword]=useState(""),[confirmPassword,setConfirmPassword]=useState("");
 const [saving,setSaving]=useState(false),[notice,setNotice]=useState("");
 const isAdmin=user?.role==="admin";
 const load=useCallback(async()=>{
  setError("");
  try{
   const me=await fetch(api+"/api/auth/me",{credentials:"include",headers:{Accept:"application/json"}});
   if(!me.ok)throw new Error(me.status===401?"Your session has expired. Please sign in again.":"Could not load your account.");
   const profile=await me.json() as User;setUser(profile);
   const jobs:Promise<void>[]=[];
   jobs.push(fetch(api+"/api/dashboard/statistics",{credentials:"include"}).then(async r=>{if(r.ok)setStats(await r.json());}));
   jobs.push(fetch(api+"/api/operations/incidents",{credentials:"include"}).then(async r=>{if(r.ok){const d=await r.json();setIncidents(d.incidents??[]);}}));
   if(profile.role==="agent"){jobs.push(fetch(api+"/api/result-details",{credentials:"include"}).then(async r=>{if(r.ok){const d=await r.json();setSubmissions(d.submissions??[]);}}));}
   if(profile.role==="agent")jobs.push(fetch(api+"/api/agent/assignments",{credentials:"include"}).then(async r=>{if(r.ok){const d=await r.json();setAssignments(d.assignments??[]);}}));
   if(profile.role==="admin"){
    jobs.push(fetch(api+"/api/admin/users",{credentials:"include"}).then(async r=>{if(r.ok){const d=await r.json();setAdminUsers(d.users??[]);}}));
    jobs.push(fetch(api+"/api/result-details",{credentials:"include"}).then(async r=>{if(r.ok){const d=await r.json();setSubmissions(d.submissions??[]);}}));
    jobs.push(fetch(api+"/api/admin/elections",{credentials:"include"}).then(async r=>{if(r.ok){const d=await r.json();setElections(d.elections??[]);}}));
   }
   await Promise.all(jobs);
  }catch(e){setError(e instanceof Error?e.message:"Dashboard could not be loaded.");}
  finally{setLoading(false);setRefreshing(false);}
 },[api]);
 useEffect(()=>{void load();},[load]);
 const bg=dark?"#0b1220":"#f7f8fa",card=dark?"#172235":"#ffffff",ink=dark?"#edf3fa":"#12233d",muted=dark?"#9aa9bd":"#728096",line=dark?"#29384d":"#e5eaf0";
 const filteredUsers=useMemo(()=>adminUsers.filter(x=>(x.full_name+" "+x.email+" "+x.role).toLowerCase().includes(search.toLowerCase())),[adminUsers,search]);
 const say=(message:string)=>{setNotice(message);setTimeout(()=>setNotice(""),3500);};
 const request=async(path:string,method="GET",body?:unknown)=>{
  const response=await fetch(api+path,{method,credentials:"include",headers:body?{"Content-Type":"application/json"}:undefined,body:body?JSON.stringify(body):undefined});
  const data=await response.json().catch(()=>({}));
  if(!response.ok)throw new Error(data.detail||data.message||"Request failed. Please try again.");
  return data;
 };
 const beginEdit=(item:ManagedUser)=>{setEditing(item);setFullName(item.full_name);setEmail(item.email);setPhone(item.phone_number??"");};
 const saveUser=async()=>{
  if(!editing)return;
  setSaving(true);try{await request("/api/admin/users/"+editing.id,"PATCH",{full_name:fullName,email,phone_number:phone||null,role:"agent",is_active:editing.is_active});setEditing(null);await load();say("Account updated.");}
  catch(e){Alert.alert("Could not update account",e instanceof Error?e.message:"Please try again.");}finally{setSaving(false);}
 };
 const toggleUser=async(item:ManagedUser)=>{
  if(item.role!=="agent"){Alert.alert("Protected account","Administrator accounts cannot be changed here.");return;}
  try{await request("/api/admin/users/"+item.id,"PATCH",{full_name:item.full_name,email:item.email,phone_number:item.phone_number??null,role:"agent",is_active:!item.is_active});await load();say(item.is_active?"Account deactivated.":"Account activated.");}
  catch(e){Alert.alert("Action failed",e instanceof Error?e.message:"Please try again.");}
 };
 const deleteUser=(item:ManagedUser)=>Alert.alert("Delete agent account?", "This permanently deletes the agent account and its linked operational records. This cannot be undone.",[
  {text:"Cancel",style:"cancel"},{text:"Delete",style:"destructive",onPress:async()=>{try{await request("/api/admin/users/"+item.id,"DELETE");await load();say("Agent account deleted.");}catch(e){Alert.alert("Delete failed",e instanceof Error?e.message:"Please try again.");}}}
 ]);
 const createElection=async()=>{
  if(!electionName.trim()||!electionDate.trim()){Alert.alert("Missing details","Enter an election name and date.");return;}
  const date=new Date(electionDate+"T00:00:00");
  if(Number.isNaN(date.getTime())){Alert.alert("Invalid date","Use YYYY-MM-DD.");return;}
  setSaving(true);try{await request("/api/elections","POST",{name:electionName.trim(),election_date:date.toISOString()});setElectionName("");setElectionDate("");await load();say("Election created.");}
  catch(e){Alert.alert("Could not create election",e instanceof Error?e.message:"Please try again.");}finally{setSaving(false);}
 };
 const activateElection=(item:Election)=>Alert.alert("Set active election?", "This will make this election the shared default for dashboards and public pages.",[
  {text:"Cancel",style:"cancel"},{text:"Activate",onPress:async()=>{try{await request("/api/admin/elections/"+item.id+"/activate","PUT");await load();say("Active election updated.");}catch(e){Alert.alert("Could not activate election",e instanceof Error?e.message:"Please try again.");}}}
 ]);
 const openSubmission=async(item:Submission)=>{try{const d=await request("/api/result-details/"+item.id);setSelectedSubmission(d.submission);setReviewNotes("");}catch(e){Alert.alert("Could not load submission",e instanceof Error?e.message:"Please try again.");}};
 const reviewResult=async(status:string)=>{if(!selectedSubmission)return;try{await request("/api/operations/results/"+selectedSubmission.id+"/reviews","POST",{status,notes:reviewNotes||null});setSelectedSubmission(null);await load();say("Result review saved.");}catch(e){Alert.alert("Review failed",e instanceof Error?e.message:"Please try again.");}};
 const updateIncident=async(item:Incident,status:string)=>{
  try{await request("/api/operations/incidents/"+item.id,"PATCH",{status,resolution_notes:item.resolution_notes??null,assigned_to:null});await load();say("Incident status updated.");}
  catch(e){Alert.alert("Could not update incident",e instanceof Error?e.message:"Please try again.");}
 };
 const saveProfile=async()=>{
  setSaving(true);try{const updated=await request("/api/auth/me","PATCH",{full_name:fullName,phone_number:phone||null});setUser(updated);say("Profile updated.");}
  catch(e){Alert.alert("Could not save profile",e instanceof Error?e.message:"Please try again.");}finally{setSaving(false);}
 };
 const changePassword=async()=>{
  if(newPassword.length<8||newPassword!==confirmPassword){Alert.alert("Check password","Use at least 8 characters and make sure both new password fields match.");return;}
  setSaving(true);try{await request("/api/auth/change-password","POST",{current_password:currentPassword,new_password:newPassword,confirm_password:confirmPassword});setCurrentPassword("");setNewPassword("");setConfirmPassword("");Alert.alert("Password changed","Please sign in again with your new password.",[{text:"OK",onPress:onLogout}]);}
  catch(e){Alert.alert("Could not change password",e instanceof Error?e.message:"Please try again.");}finally{setSaving(false);}
 };
 const back=()=>{if(screen!=="overview"){setScreen("overview");setEditing(null);}else onBack();};
 const headerTitle=screen==="overview"?"Dashboard":screen==="users"?"User management":screen==="elections"?"Election management":screen==="incidents"?"Incident centre":screen==="verification"?"Result verification":"Account settings";
 const inputStyle=[s.input,{backgroundColor:card,color:ink,borderColor:line}];
 const cardStyle=[s.card,{backgroundColor:card,borderColor:line}];
 return <ScrollView style={{flex:1,backgroundColor:bg}} contentContainerStyle={s.page} keyboardShouldPersistTaps="handled" refreshControl={<RefreshControl refreshing={refreshing} onRefresh={()=>{setRefreshing(true);void load();}} tintColor="#147d72"/>}>
  <View style={s.topLine}><Pressable onPress={back} style={s.back}><Feather name="arrow-left" size={19} color={ink}/></Pressable><View style={{flex:1}}><Text style={[s.eyebrow,{color:muted}]}>{isAdmin?"ADMINISTRATOR WORKSPACE":"USER WORKSPACE"}</Text><Text style={[s.title,{color:ink}]}>{headerTitle}</Text></View><Pressable onPress={()=>{void load();}} style={s.back}><Feather name="refresh-cw" size={17} color={ink}/></Pressable></View>
  {notice?<Text style={s.notice}>{notice}</Text>:null}
  {loading?<View style={s.loading}><ActivityIndicator color="#147d72"/><Text style={{color:muted}}>Loading your dashboard…</Text></View>:error?<View style={cardStyle}><Text style={{color:"#b42318"}}>{error}</Text><Action title="Try again" onPress={()=>void load()}/></View>:<>
  {screen==="overview"&&<>
   <View style={s.welcome}><View style={{flex:1}}><Text style={[s.welcomeTitle,{color:ink}]}>Welcome, {user?.full_name?.split(" ")[0]||"User"}</Text><Text style={[s.subtitle,{color:muted}]}>{isAdmin?"State-wide monitoring and administration":"Your monitoring activity and assigned polling units"}</Text></View><View style={s.avatar}><Feather name={isAdmin?"shield":"user"} size={22} color="#147d72"/></View></View>
   <View style={s.banner}><Text style={s.bannerLabel}>{stats?.election?.name||"Rivers State election monitoring"}</Text><Text style={s.bannerCopy}>Monitoring information is unofficial and does not represent an official declaration.</Text></View>
   {isAdmin?<><Text style={[s.section,{color:ink}]}>State overview</Text><View style={s.grid}>
    <Metric label="Polling units" value={n(stats?.total_polling_units)} icon="map-pin" card={card} ink={ink} muted={muted}/>
    <Metric label="Assigned units" value={n(stats?.assigned_polling_units)} icon="users" card={card} ink={ink} muted={muted}/>
    <Metric label="Submitted units" value={n(stats?.submitted_polling_units)} icon="file-text" card={card} ink={ink} muted={muted}/>
    <Metric label="Reporting coverage" value={pct(stats?.submission_coverage_percent)} icon="activity" card={card} ink={ink} muted={muted}/>
    <Metric label="Open incidents" value={n(stats?.open_incidents)} icon="alert-triangle" card={card} ink={ink} muted={muted}/>
    <Metric label="Review flags" value={n(stats?.active_flags)} icon="flag" card={card} ink={ink} muted={muted}/>
    <Metric label="Registered accounts" value={n(adminUsers.length)} icon="user-check" card={card} ink={ink} muted={muted}/>
   </View>
   <Text style={[s.section,{color:ink}]}>Administration</Text><View style={cardStyle}>
    <RowAction title="User management" detail={adminUsers.length+" registered accounts"} icon="users" ink={ink} muted={muted} onPress={()=>setScreen("users")}/>
    <RowAction title="Election management" detail={elections.length+" election records"} icon="calendar" ink={ink} muted={muted} onPress={()=>setScreen("elections")}/>
    <RowAction title="Result verification" detail={submissions.length+" submitted result records"} icon="check-circle" ink={ink} muted={muted} onPress={()=>setScreen("verification")}/>
    <RowAction title="Incident centre" detail={incidents.length+" incident reports"} icon="alert-circle" ink={ink} muted={muted} onPress={()=>setScreen("incidents")}/>
    <RowAction title="Result monitoring" detail="Open reporting figures and LGA progress" icon="bar-chart-2" ink={ink} muted={muted} onPress={()=>onNavigate("Results")}/>
   </View>
   <Text style={[s.section,{color:ink}]}>LGA reporting progress</Text><View style={cardStyle}>
    {(stats?.lga_progress??[]).map(x=><View key={x.lga} style={s.progressRow}><View style={s.progressHead}><Text style={[s.rowTitle,{color:ink}]}>{x.lga}</Text><Text style={[s.rowMeta,{color:muted}]}>{n(x.submitted_polling_units)} / {n(x.total_polling_units)} · {pct(x.coverage_percent)}</Text></View><View style={s.track}><View style={[s.fill,{width:(Math.max(0,Math.min(100,x.coverage_percent??0))+"%") as `${number}%`}]}/></View></View>)}
    {!stats?.lga_progress?.length?<Text style={{color:muted}}>No LGA reporting data available yet.</Text>:null}
   </View>
   </>:<><Text style={[s.section,{color:ink}]}>Your overview</Text><View style={s.grid}>
    <Metric label="Assigned units" value={n(assignments.length)} icon="map-pin" card={card} ink={ink} muted={muted}/>
    <Metric label="Area reporting" value={pct(stats?.submission_coverage_percent)} icon="activity" card={card} ink={ink} muted={muted}/>
    <Metric label="Open incidents" value={n(incidents.filter(i=>i.status==="open"||i.status==="investigating").length)} icon="alert-triangle" card={card} ink={ink} muted={muted}/>
    <Metric label="Incident reports" value={n(incidents.length)} icon="file-text" card={card} ink={ink} muted={muted}/>
   </View><Text style={[s.section,{color:ink}]}>Your polling-unit assignments</Text><View style={cardStyle}>
    {assignments.length?assignments.map(a=><View key={a.assignment_id} style={[s.assignment,{borderBottomColor:line}]}><Text style={[s.rowTitle,{color:ink}]}>{a.polling_unit.code} · {a.polling_unit.name}</Text><Text style={[s.rowMeta,{color:muted}]}>{a.polling_unit.ward}, {a.polling_unit.lga}</Text><Text style={[s.rowMeta,{color:muted,marginTop:5}]}>{a.election.name}</Text></View>):<Text style={{color:muted}}>No polling-unit assignment is currently linked to this account.</Text>}
   </View><Text style={[s.section,{color:ink}]}>Your activity</Text><View style={cardStyle}>
    <RowAction title="Submit a result" detail="Enter a result for an assigned polling unit" icon="file-plus" ink={ink} muted={muted} onPress={()=>onNavigate("Submit")}/>
    <RowAction title="Report an incident" detail="Submit a monitoring or operational report" icon="alert-circle" ink={ink} muted={muted} onPress={()=>onNavigate("Report")}/>
    <RowAction title="View results" detail="See available reporting figures" icon="bar-chart-2" ink={ink} muted={muted} onPress={()=>onNavigate("Results")}/>
   </View></>}
   <Text style={[s.section,{color:ink}]}>Account</Text><View style={cardStyle}><Text style={[s.rowTitle,{color:ink}]}>{user?.full_name}</Text><Text style={[s.rowMeta,{color:muted}]}>{user?.email}</Text><Text style={[s.rowMeta,{color:muted}]}>{user?.phone_number||"No phone number added"} · {user?.role}</Text>
    {user?.must_change_password?<Text style={s.warning}>A password update is required. Open Account settings below.</Text>:null}
    <RowAction title="Account settings" detail="Update your profile and password" icon="settings" ink={ink} muted={muted} onPress={()=>{setFullName(user?.full_name??"");setPhone(user?.phone_number??"");setScreen("profile");}}/>
    <Pressable onPress={onLogout} style={[s.logout,{borderColor:line}]}><Feather name="log-out" color="#b42318" size={16}/><Text style={{color:"#b42318",fontWeight:"700"}}>Sign out</Text></Pressable>
   </View>
  </>}
  {screen==="users"&&isAdmin&&<><Text style={[s.help,{color:muted}]}>Review registered accounts, edit agent details, activate or deactivate accounts, and remove agent accounts.</Text>
   <TextInput value={search} onChangeText={setSearch} placeholder="Search name, email or role" placeholderTextColor={muted} style={inputStyle}/>
   {editing?<View style={cardStyle}><Text style={[s.section,{color:ink,marginTop:0}]}>Edit agent account</Text><Field label="Full name" value={fullName} onChange={setFullName} style={inputStyle}/><Field label="Email" value={email} onChange={setEmail} style={inputStyle}/><Field label="Phone number" value={phone} onChange={setPhone} style={inputStyle}/><View style={s.buttonRow}><Action title="Cancel" secondary onPress={()=>setEditing(null)}/><Action title={saving?"Saving…":"Save changes"} disabled={saving} onPress={()=>void saveUser()}/></View></View>:null}
   {filteredUsers.map(item=><View key={item.id} style={cardStyle}><View style={s.userHead}><View style={{flex:1}}><Text style={[s.rowTitle,{color:ink}]}>{item.full_name}</Text><Text style={[s.rowMeta,{color:muted}]}>{item.email}</Text><Text style={[s.rowMeta,{color:muted}]}>{item.phone_number||"No phone"} · {item.role}</Text></View><Text style={[s.status,{color:item.is_active?"#147d72":"#b42318"}]}>{item.is_active?"ACTIVE":"INACTIVE"}</Text></View>
    {item.role==="agent"?<View style={s.buttonRow}><Action title="Edit" secondary onPress={()=>beginEdit(item)}/><Action title={item.is_active?"Deactivate":"Activate"} secondary onPress={()=>void toggleUser(item)}/><Action title="Delete" danger onPress={()=>deleteUser(item)}/></View>:<Text style={[s.rowMeta,{color:muted}]}>Administrator account · protected</Text>}
   </View>)}
   {!filteredUsers.length?<Text style={{color:muted}}>No matching accounts.</Text>:null}
  </>}
  {screen==="elections"&&isAdmin&&<><Text style={[s.help,{color:muted}]}>Create election records and choose which election is used as the shared default for monitoring dashboards.</Text>
   <View style={cardStyle}><Text style={[s.section,{color:ink,marginTop:0}]}>Create election</Text><Field label="Election name" value={electionName} onChange={setElectionName} style={inputStyle}/><Field label="Election date (YYYY-MM-DD)" value={electionDate} onChange={setElectionDate} style={inputStyle}/><Action title={saving?"Creating…":"Create election"} disabled={saving} onPress={()=>void createElection()}/></View>
   <Text style={[s.section,{color:ink}]}>Election records</Text>
   {elections.map(item=><View key={item.id} style={cardStyle}><Text style={[s.rowTitle,{color:ink}]}>{item.name}</Text><Text style={[s.rowMeta,{color:muted}]}>{new Date(item.election_date).toLocaleDateString("en-NG")} · {item.state}</Text><View style={s.buttonRow}>{item.is_active?<Text style={s.activeLabel}>ACTIVE ELECTION</Text>:<Action title="Set as active" onPress={()=>activateElection(item)}/>}</View></View>)}
   {!elections.length?<Text style={{color:muted}}>No election records found.</Text>:null}
  </>}

  {screen==="verification"&&<><Text style={[s.help,{color:muted}]}>Review submitted polling-unit records. Admins can record verification decisions; agents can inspect the status of their own submissions.</Text>
   {selectedSubmission?<View style={cardStyle}><Text style={[s.section,{color:ink,marginTop:0}]}>Submission #{selectedSubmission.id}</Text><Text style={[s.rowMeta,{color:muted}]}>Status: {selectedSubmission.verification_status} · {selectedSubmission.is_flagged?"Flagged for review":"No active flag"}</Text><View style={s.grid}><Metric label="Accredited voters" value={n(selectedSubmission.accredited_voters)} icon="users" card={card} ink={ink} muted={muted}/><Metric label="Valid votes" value={n(selectedSubmission.valid_votes)} icon="check" card={card} ink={ink} muted={muted}/><Metric label="Rejected votes" value={n(selectedSubmission.rejected_votes)} icon="x-circle" card={card} ink={ink} muted={muted}/></View><Text style={[s.section,{color:ink}]}>Party totals</Text>{selectedSubmission.party_results.map((p,i)=><Text key={p.party+"-"+i} style={[s.rowMeta,{color:ink,marginBottom:6}]}>{p.party}: {n(p.votes)}</Text>)}{isAdmin?<><Text style={[s.fieldLabel,{marginTop:14}]}>Review notes (optional)</Text><TextInput value={reviewNotes} onChangeText={setReviewNotes} multiline placeholder="Add a review note" placeholderTextColor={muted} style={[inputStyle,{minHeight:75,textAlignVertical:"top"}]}/><View style={s.buttonRow}><Action title="Under review" secondary onPress={()=>void reviewResult("under_review")}/><Action title="Verify" onPress={()=>void reviewResult("verified")}/><Action title="Dispute" danger onPress={()=>void reviewResult("disputed")}/><Action title="Request correction" secondary onPress={()=>void reviewResult("correction_requested")}/></View></>:null}<Action title="Close details" secondary onPress={()=>setSelectedSubmission(null)}/></View>:null}
   {submissions.map(item=><Pressable key={item.id} onPress={()=>void openSubmission(item)} style={cardStyle}><View style={s.userHead}><View style={{flex:1}}><Text style={[s.rowTitle,{color:ink}]}>{item.polling_unit.code} · {item.polling_unit.name}</Text><Text style={[s.rowMeta,{color:muted}]}>{item.polling_unit.ward}, {item.polling_unit.lga}</Text><Text style={[s.rowMeta,{color:muted}]}>Submitted by {item.agent.full_name}</Text></View><Text style={[s.status,{color:item.verification_status==="verified"?"#147d72":item.verification_status==="disputed"?"#b42318":"#9a6700"}]}>{item.verification_status.replaceAll("_"," ").toUpperCase()}</Text></View><Text style={[s.rowMeta,{color:muted,marginTop:8}]}>{item.is_flagged?"Flagged · ":""}{new Date(item.submitted_at).toLocaleString("en-NG")} · Tap to inspect</Text></Pressable>)}
   {!submissions.length?<Text style={{color:muted}}>No result submissions are available.</Text>:null}
  </>}
  {screen==="incidents"&&<><Text style={[s.help,{color:muted}]}>Review submitted incident reports. Administrators can update report status; agents can view their own reports.</Text>
   {incidents.map(item=><View key={item.id} style={cardStyle}><View style={s.userHead}><Text style={[s.rowTitle,{color:ink,flex:1}]}>{item.category}</Text><Text style={[s.status,{color:item.severity==="high"||item.severity==="critical"?"#b42318":"#9a6700"}]}>{item.severity.toUpperCase()}</Text></View><Text style={[s.rowMeta,{color:muted}]}>{new Date(item.created_at).toLocaleString("en-NG")} · {item.status}</Text><Text style={[s.description,{color:ink}]}>{item.description}</Text><Text style={[s.rowMeta,{color:muted}]}>Incident #{item.id} · Election #{item.election_id}</Text>
    {isAdmin?<View style={s.buttonRow}><Action title="Investigating" secondary onPress={()=>void updateIncident(item,"investigating")}/><Action title="Resolved" onPress={()=>void updateIncident(item,"resolved")}/><Action title="Closed" secondary onPress={()=>void updateIncident(item,"closed")}/></View>:null}
   </View>)}
   {!incidents.length?<Text style={{color:muted}}>No incident reports found.</Text>:null}
  </>}
  {screen==="profile"&&<><Text style={[s.help,{color:muted}]}>Update your name and phone number. Your account role and email address cannot be changed here.</Text><View style={cardStyle}><Field label="Full name" value={fullName} onChange={setFullName} style={inputStyle}/><Field label="Phone number" value={phone} onChange={setPhone} style={inputStyle}/><Action title={saving?"Saving…":"Save profile"} disabled={saving} onPress={()=>void saveProfile()}/></View>
   <Text style={[s.section,{color:ink}]}>Change password</Text><View style={cardStyle}><Field label="Current password" value={currentPassword} onChange={setCurrentPassword} style={inputStyle} secure/><Field label="New password (at least 8 characters)" value={newPassword} onChange={setNewPassword} style={inputStyle} secure/><Field label="Confirm new password" value={confirmPassword} onChange={setConfirmPassword} style={inputStyle} secure/><Action title={saving?"Updating…":"Change password"} disabled={saving} onPress={()=>void changePassword()}/></View>
  </>}
  </>}
 </ScrollView>;
}
function Field({label,value,onChange,style,secure=false}:{label:string;value:string;onChange:(v:string)=>void;style:any;secure?:boolean}){return <View style={{marginBottom:12}}><Text style={s.fieldLabel}>{label}</Text><TextInput value={value} onChangeText={onChange} autoCapitalize="none" secureTextEntry={secure} placeholder={label} placeholderTextColor="#8994a5" style={style}/></View>}
function Action({title,onPress,secondary=false,danger=false,disabled=false}:{title:string;onPress:()=>void;secondary?:boolean;danger?:boolean;disabled?:boolean}){return <Pressable disabled={disabled} onPress={onPress} style={[s.action,{backgroundColor:danger?"#fff1f0":secondary?"#edf2f6":"#147d72",opacity:disabled?0.55:1}]}><Text style={{color:danger?"#b42318":secondary?"#334155":"#ffffff",fontSize:11,fontWeight:"800"}}>{title}</Text></Pressable>}
function Metric({label,value,icon,card,ink,muted}:{label:string;value:string;icon:keyof typeof Feather.glyphMap;card:string;ink:string;muted:string}){return <View style={[s.metric,{backgroundColor:card}]}><Feather name={icon} size={18} color="#147d72"/><Text style={[s.metricValue,{color:ink}]}>{value}</Text><Text style={[s.metricLabel,{color:muted}]}>{label}</Text></View>}
function RowAction({title,detail,icon,ink,muted,onPress}:{title:string;detail:string;icon:keyof typeof Feather.glyphMap;ink:string;muted:string;onPress:()=>void}){return <Pressable onPress={onPress} style={s.rowAction}><View style={s.actionIcon}><Feather name={icon} color="#147d72" size={18}/></View><View style={{flex:1}}><Text style={[s.rowTitle,{color:ink}]}>{title}</Text><Text style={[s.rowMeta,{color:muted}]}>{detail}</Text></View><Feather name="chevron-right" color={muted} size={18}/></Pressable>}
const s=StyleSheet.create({
 page:{padding:18,paddingBottom:32},topLine:{flexDirection:"row",alignItems:"center",gap:10,marginBottom:16},back:{width:38,height:38,borderRadius:11,backgroundColor:"#e8edf2",alignItems:"center",justifyContent:"center"},eyebrow:{fontSize:9,fontWeight:"800",letterSpacing:1.2},title:{fontSize:21,fontWeight:"800",marginTop:3},welcome:{flexDirection:"row",alignItems:"center",marginBottom:18},welcomeTitle:{fontSize:24,fontWeight:"800"},subtitle:{fontSize:12,marginTop:4,lineHeight:18},avatar:{width:46,height:46,borderRadius:23,backgroundColor:"#e8f4f1",alignItems:"center",justifyContent:"center"},banner:{backgroundColor:"#12233d",borderRadius:15,padding:16,marginBottom:18},bannerLabel:{color:"#fff",fontSize:15,fontWeight:"800"},bannerCopy:{color:"#cbd5e1",fontSize:11,lineHeight:17,marginTop:6},section:{fontSize:16,fontWeight:"800",marginTop:18,marginBottom:10},grid:{flexDirection:"row",flexWrap:"wrap",gap:10},metric:{width:"48%",minHeight:100,borderRadius:13,padding:13,borderWidth:1,borderColor:"#e7ebf0"},metricValue:{fontSize:21,fontWeight:"800",marginTop:8},metricLabel:{fontSize:11,marginTop:3},card:{borderWidth:1,borderRadius:14,padding:14,marginBottom:10},rowAction:{minHeight:64,flexDirection:"row",alignItems:"center",gap:12,borderBottomWidth:1,borderBottomColor:"#edf0f4"},actionIcon:{width:36,height:36,borderRadius:10,backgroundColor:"#e8f4f1",alignItems:"center",justifyContent:"center"},rowTitle:{fontSize:13,fontWeight:"800"},rowMeta:{fontSize:11,marginTop:4},progressRow:{marginBottom:14},progressHead:{flexDirection:"row",justifyContent:"space-between",gap:8,marginBottom:7},track:{height:7,borderRadius:8,backgroundColor:"#e8edf2",overflow:"hidden"},fill:{height:7,borderRadius:8,backgroundColor:"#147d72"},assignment:{paddingVertical:12,borderBottomWidth:1},loading:{padding:35,alignItems:"center",gap:12},logout:{marginTop:14,borderWidth:1,borderRadius:10,padding:12,flexDirection:"row",alignItems:"center",justifyContent:"center",gap:8},warning:{color:"#9a6700",fontSize:12,marginTop:12},help:{fontSize:12,lineHeight:18,marginBottom:14},input:{borderWidth:1,borderRadius:10,paddingHorizontal:12,paddingVertical:11,fontSize:13,marginTop:5},fieldLabel:{fontSize:11,fontWeight:"700",color:"#718096"},buttonRow:{flexDirection:"row",flexWrap:"wrap",gap:8,marginTop:12},action:{paddingHorizontal:12,paddingVertical:10,borderRadius:9,alignSelf:"flex-start"},userHead:{flexDirection:"row",alignItems:"flex-start",gap:8},status:{fontSize:9,fontWeight:"900",letterSpacing:.5},description:{fontSize:12,lineHeight:18,marginVertical:10},activeLabel:{fontSize:10,fontWeight:"900",color:"#147d72",paddingVertical:10},notice:{backgroundColor:"#e8f4f1",color:"#11665c",padding:10,borderRadius:9,marginBottom:12,fontSize:12,fontWeight:"700"}
});
