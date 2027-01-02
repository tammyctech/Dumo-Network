import { useEffect, useMemo, useState, type FormEvent } from "react";

import {

  CalendarDays,

  Users,

  MapPin,

  PlusCircle,

  CheckCircle2,

  AlertCircle,

  RefreshCw,
  LoaderCircle,
  Trash2,


} from "lucide-react";

import ViewportPortal from "../components/ViewportPortal";
import { useAuth } from "../context/AuthContext";



const API_URL = import.meta.env.DEV ? (import.meta.env.VITE_API_URL || "http://127.0.0.1:8000").replace(/\/$/, "") : "";



const RIVERS_LGAS = [

  "Abua/Odual", "Ahoada East", "Ahoada West", "Akuku-Toru", "Andoni",

  "Asari-Toru", "Bonny", "Degema", "Eleme", "Emohua", "Etche",

  "Gokana", "Ikwerre", "Khana", "Obio/Akpor", "Ogba/Egbema/Ndoni",

  "Ogu/Bolo", "Okrika", "Omuma", "Opobo/Nkoro", "Oyigbo",

  "Port Harcourt", "Tai",

];



type Election = { id: number; name: string; election_date: string; is_active?: boolean };

type PollingUnit = {

  id: number;

  code: string;

  name: string;

  lga: string;

  ward: string;

};

type Ward = { id: number; name: string; ward_number: number };
type WardsResponse = { state: string; lga: string; total_wards: number; wards: Ward[] };
type Agent = { id: number; full_name: string; email: string };

type ElectionResponse = Election & { state: string };

type AssignmentResponse = {

  message: string;

  election_id: number;

  polling_unit_id: number;

  agent_id: number;

};



async function readApiError(response: Response): Promise<string> {

  try {

const data = await response.json();

    if (typeof data.detail === "string") return data.detail;

    if (Array.isArray(data.detail)) {

      return data.detail.map((item: { msg?: string }) => item.msg || "Invalid input").join(", ");

    }

    return data.message || `Request failed (${response.status})`;

  } catch {

    return `Request failed (${response.status})`;

  }

}



export default function AdminElections() {

const { token, user } = useAuth();

const isAdmin = user?.role === "admin";



const [electionName, setElectionName] = useState("");

const [electionDate, setElectionDate] = useState("");

const [elections, setElections] = useState<Election[]>([]);

const [pollingUnits, setPollingUnits] = useState<PollingUnit[]>([]);

const [agents, setAgents] = useState<Agent[]>([]);
const [registeredWards, setRegisteredWards] = useState<Ward[]>([]);
const [loadingWards, setLoadingWards] = useState(false);
const [wardError, setWardError] = useState("");



const [selectedElection, setSelectedElection] = useState("");

const [selectedLga, setSelectedLga] = useState("");

const [selectedWard, setSelectedWard] = useState("");

const [selectedPollingUnit, setSelectedPollingUnit] = useState("");

const [selectedAgent, setSelectedAgent] = useState("");





const [loadingOptions, setLoadingOptions] = useState(true);

const [creating, setCreating] = useState(false);
const [activatingElectionId, setActivatingElectionId] = useState<number | null>(null);

const [assigning, setAssigning] = useState(false);
const [assignmentFeedback, setAssignmentFeedback] = useState<{ type: "error" | "success"; message: string } | null>(null);

const [refreshKey, setRefreshKey] = useState(0);

const [error, setError] = useState("");

const [success, setSuccess] = useState("");
const [clearTarget, setClearTarget] = useState<Election | null>(null);
const [clearConfirmation, setClearConfirmation] = useState("");
const [clearingResults, setClearingResults] = useState(false);
const [deleteTarget, setDeleteTarget] = useState<Election | null>(null);
const [deleteConfirmation, setDeleteConfirmation] = useState("");
const [deletingElection, setDeletingElection] = useState(false);



  useEffect(() => {

    if (!token || !isAdmin) {

      setLoadingOptions(false);

      return;

    }



const controller = new AbortController();

    async function loadOptions() {

      setLoadingOptions(true);

      setError("");

      try {

const headers = { Authorization: `Bearer ${token}` };

const [electionsResponse, unitsResponse, agentsResponse] = await Promise.all([

          fetch(`${API_URL}/api/admin/elections`, { headers, signal: controller.signal }),

          fetch(`${API_URL}/api/admin/polling-units`, { headers, signal: controller.signal }),

          fetch(`${API_URL}/api/admin/agents`, { headers, signal: controller.signal }),

        ]);



        if (!electionsResponse.ok) throw new Error(await readApiError(electionsResponse));

        if (!unitsResponse.ok) throw new Error(await readApiError(unitsResponse));

        if (!agentsResponse.ok) throw new Error(await readApiError(agentsResponse));



const [electionsData, unitsData, agentsData] = await Promise.all([

          electionsResponse.json(), unitsResponse.json(), agentsResponse.json(),

        ]);

        // Both admin endpoints are scoped by their backend routes. Do not
        // reject the election list based on an optional response-level state field.
        if (controller.signal.aborted) return;

        setElections(Array.isArray(electionsData.elections) ? electionsData.elections : []);
        const activeElection = Array.isArray(electionsData.elections) ? electionsData.elections.find((item: Election) => item.is_active) : undefined;
        if (activeElection) setSelectedElection((current) => current || String(activeElection.id));

        setPollingUnits(Array.isArray(unitsData.polling_units) ? unitsData.polling_units : []);

        setAgents(Array.isArray(agentsData.agents) ? agentsData.agents : []);

      } catch (err) {

        if (!controller.signal.aborted) {

          setError(err instanceof Error ? err.message : "Unable to load administration options.");

        }

      } finally {

        if (!controller.signal.aborted) setLoadingOptions(false);

      }

    }

    void loadOptions();

    return () => controller.abort();

  }, [token, isAdmin, refreshKey]);



  useEffect(() => {
    setRegisteredWards([]);
    setWardError("");
    if (!selectedLga || !token || !isAdmin) {
      setLoadingWards(false);
      return;
    }
    const controller = new AbortController();
    async function loadWards() {
      setLoadingWards(true);
      try {
        const response = await fetch(
          `${API_URL}/api/wards?lga=${encodeURIComponent(selectedLga)}`,
          { headers: { Authorization: `Bearer ${token}` }, signal: controller.signal }
        );
        if (!response.ok) throw new Error(await readApiError(response));
        const data: WardsResponse = await response.json();
        if (!Array.isArray(data.wards)) throw new Error("Invalid ward response from server.");
        if (!controller.signal.aborted) setRegisteredWards(data.wards);
      } catch (err) {
        if (!controller.signal.aborted) setWardError(err instanceof Error ? err.message : "Unable to load wards.");
      } finally {
        if (!controller.signal.aborted) setLoadingWards(false);
      }
    }
    void loadWards();
    return () => controller.abort();
  }, [selectedLga, token, isAdmin, refreshKey]);

  const wards = useMemo(
    () => [...registeredWards]
      .sort((a, b) => a.ward_number - b.ward_number || a.name.localeCompare(b.name))
      .map((ward) => ward.name)
      .filter((name, index, values) => values.indexOf(name) === index),
    [registeredWards]
  );

  const sortedElections = useMemo(
    () =>
      [...elections].sort(
        (a, b) =>
          new Date(b.election_date).getTime() -
          new Date(a.election_date).getTime()
      ),
    [elections]
  );

  const filteredPollingUnits = useMemo(() => {
    if (!selectedLga || !selectedWard) return [];
    return pollingUnits.filter((unit) =>
      unit.lga?.trim().toLowerCase() === selectedLga.toLowerCase() &&
      unit.ward?.trim().toLowerCase() === selectedWard.toLowerCase()
    );
  }, [pollingUnits, selectedLga, selectedWard]);



  async function createElection(event: FormEvent<HTMLFormElement>) {

    event.preventDefault();

    setError("");

    setSuccess("");

    if (!token || !isAdmin) return setError("Administrator access required.");

    if (!electionName.trim() || !electionDate) return setError("Enter the election name and date.");

    setCreating(true);

    try {

const response = await fetch(`${API_URL}/api/elections`, {

        method: "POST",

        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },

        body: JSON.stringify({

          name: electionName.trim(),

          election_date: new Date(electionDate).toISOString(),

        }),

      });

      if (!response.ok) throw new Error(await readApiError(response));

const election: ElectionResponse = await response.json();

      setElections((previous) => [{ id: election.id, name: election.name, election_date: election.election_date }, ...previous]);

      setSelectedElection(String(election.id));

      setElectionName("");

      setElectionDate("");

      setSuccess(`Election "${election.name}" created successfully.`);

    } catch (err) {

      setError(err instanceof Error ? err.message : "Unable to create election.");

    } finally {

      setCreating(false);

    }

  }



  async function activateElection(election: Election) {
    if (!token || !isAdmin || activatingElectionId !== null) return;
    if (election.is_active) return;
    const confirmed = window.confirm(
      `Make "${election.name}" the active election for the system? Dashboards and public results will use this election. Existing election records and submissions will be preserved.`
    );
    if (!confirmed) return;

    setError("");
    setSuccess("");
    setActivatingElectionId(election.id);
    try {
      const response = await fetch(
        `${API_URL}/api/admin/elections/${election.id}/activate`,
        { method: "PUT", headers: { Authorization: `Bearer ${token}` } }
      );
      if (!response.ok) throw new Error(await readApiError(response));
      const data = await response.json();
      setElections((previous) => previous.map((item) => ({
        ...item,
        is_active: item.id === election.id,
      })));
      setSelectedElection(String(election.id));
      setSuccess(data.message || `"${election.name}" is now the active election.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to activate election.");
    } finally {
      setActivatingElectionId(null);
    }
  }


  async function deleteElection(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSuccess("");
    if (!token || !isAdmin || !deleteTarget) return setError("Administrator access required.");
    if (deleteConfirmation !== "DELETE ELECTION") {
      return setError('Type "DELETE ELECTION" exactly to confirm.');
    }
    setDeletingElection(true);
    try {
      const response = await fetch(`${API_URL}/api/admin/elections/${deleteTarget.id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ confirmation: deleteConfirmation }),
      });
      if (!response.ok) throw new Error(await readApiError(response));
      const data = await response.json();
      setElections((previous) => previous.filter((item) => item.id !== deleteTarget.id));
      if (selectedElection === String(deleteTarget.id)) {
        const remaining = elections.find((item) => item.id !== deleteTarget.id);
        setSelectedElection(remaining ? String(remaining.id) : "");
      }
      setSuccess(data.message || `"${deleteTarget.name}" was deleted.`);
      setDeleteTarget(null);
      setDeleteConfirmation("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to delete election.");
    } finally {
      setDeletingElection(false);
    }
  }

  async function assignAgent(event: FormEvent<HTMLFormElement>) {

    event.preventDefault();
    if (assigning) return;

    setAssignmentFeedback(null);

    if (!token || !isAdmin) return setAssignmentFeedback({ type: "error", message: "Administrator access required." });

    if (!selectedElection || !selectedLga || !selectedWard || !selectedPollingUnit || !selectedAgent) {

      return setAssignmentFeedback({ type: "error", message: "Select an election, LGA, ward, polling unit, and agent." });

    }

const unit = pollingUnits.find((item) => item.id === Number(selectedPollingUnit));

    if (!unit || unit.lga?.trim().toLowerCase() !== selectedLga.toLowerCase() || unit.ward?.trim() !== selectedWard) {

      return setAssignmentFeedback({ type: "error", message: "The polling unit does not belong to the selected LGA and ward." });

    }

    setAssigning(true);

    try {

const response = await fetch(`${API_URL}/api/agent-assignments`, {

        method: "POST",

        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },

        body: JSON.stringify({

          election_id: Number(selectedElection),

          polling_unit_id: Number(selectedPollingUnit),

          agent_id: Number(selectedAgent),

        }),

      });

      if (!response.ok) throw new Error(await readApiError(response));

const assignment: AssignmentResponse = await response.json();

const agent = agents.find((item) => item.id === assignment.agent_id);

const assignedUnit = pollingUnits.find((item) => item.id === assignment.polling_unit_id);

      setAssignmentFeedback({ type: "success", message: `${agent?.full_name || "Agent"} successfully assigned to ${assignedUnit?.name || "polling unit"}.` });

      setSelectedPollingUnit("");

      setSelectedAgent("");

      

    } catch (err) {

      setAssignmentFeedback({ type: "error", message: err instanceof Error ? err.message : "Unable to assign agent." });

    } finally {

      setAssigning(false);

    }

  }

  async function clearLiveResults(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSuccess("");
    if (!token || !isAdmin || !clearTarget) return setError("Administrator access required.");
    if (clearConfirmation !== "CLEAR ELECTION RESULTS") {
      return setError('Type "CLEAR ELECTION RESULTS" exactly to confirm.');
    }

    setClearingResults(true);
    try {
      const response = await fetch(
        `${API_URL}/api/admin/elections/${clearTarget.id}/results`,
        {
          method: "DELETE",
          headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
          body: JSON.stringify({ confirmation: clearConfirmation }),
        }
      );
      if (!response.ok) throw new Error(await readApiError(response));
      const data = await response.json();
      setSuccess(data.message || `Live result data for "${clearTarget.name}" was cleared.`);
      setClearTarget(null);
      setClearConfirmation("");
      setRefreshKey((value) => value + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to clear live election data.");
    } finally {
      setClearingResults(false);
    }
  }



const inputClass = "mt-2 w-full rounded-xl border border-slate-300 bg-white px-4 py-3";



  if (!isAdmin) {

    return (

      <div className="rounded-xl border border-red-200 bg-red-50 p-6">

        <h1 className="text-lg font-semibold text-red-800">Access Restricted</h1>

        <p className="mt-2 text-sm text-red-700">Election administration is available only to administrators.</p>

      </div>

    );

  }



  return (

    <div className="space-y-6">

      <div className="flex flex-wrap items-center justify-between gap-4">

        <div>

          <h1 className="text-2xl font-bold text-slate-900">Election Administration</h1>

          <p className="mt-2 text-sm text-slate-500">Manage Rivers State elections and polling-unit assignments.</p>

        </div>

        <button type="button" disabled={loadingOptions} onClick={() => setRefreshKey((value) => value + 1)}

          className="flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50">

          <RefreshCw size={17} /> Refresh Data

        </button>

      </div>



      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">

        <div className="flex items-center gap-2 text-sm font-semibold text-amber-950">

          <AlertCircle size={18} /> Unofficial — Agent-Submitted Data

        </div>

        <p className="mt-2 text-sm text-amber-800">The PollEye Election Monitoring System collects unofficial election information submitted by assigned polling-unit agents. These figures are not officially declared election results.</p>

      </div>



      {error && <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"><span>{error}</span><button type="button" disabled={loadingOptions} onClick={() => setRefreshKey((value) => value + 1)} className="min-h-11 rounded-lg border border-red-300 px-3 font-semibold hover:bg-red-100 disabled:opacity-50">{loadingOptions ? "Refreshing…" : "Retry loading data"}</button></div>}

      {success && <div role="status" className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-700"><CheckCircle2 size={18} />{success}</div>}



      <div className="grid gap-4 md:grid-cols-3">

        {[

          { label: "Elections", value: elections.length, icon: CalendarDays },

          { label: "Polling Units", value: pollingUnits.length, icon: MapPin },

          { label: "Active Agents", value: agents.length, icon: Users },

        ].map((card) => {

const Icon = card.icon;

          return (

            <div key={card.label} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">

              <div className="flex items-center justify-between"><p className="text-sm text-slate-500">{card.label}</p><Icon size={20} className="text-emerald-600" /></div>

              <p className="mt-3 text-3xl font-bold tabular-nums text-[var(--workspace-ink)]">{loadingOptions ? "..." : card.value}</p>

            </div>

          );

        })}

      </div>

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-200 px-5 py-4 sm:px-6">
          <h2 className="text-lg font-semibold text-slate-900">
            Rivers State elections
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            Set the system-wide active election, or select an election separately for agent assignment.
          </p>
        </div>

        {loadingOptions && elections.length === 0 ? (
          <div role="status" className="space-y-3 p-5">
            <span className="sr-only">Loading elections</span>
            {[0, 1, 2].map((row) => (
              <div
                key={row}
                aria-hidden="true"
                className="h-14 animate-pulse rounded-xl bg-slate-100"
              />
            ))}
          </div>
        ) : sortedElections.length === 0 ? (
          <div className="p-6 text-sm text-slate-600">
            {error
              ? "Election records are unavailable. Refresh to try again."
              : "No Rivers State elections have been created yet."}
          </div>
        ) : (
          <ul className="admin-election-list divide-y divide-slate-100">
            {sortedElections.map((election) => {
              const isSelected =
                selectedElection === String(election.id);

              return (
                <li
                  key={election.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 sm:px-6"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="break-words text-sm font-semibold text-[var(--workspace-ink)]">
                        {election.name}
                      </p>
                      {election.is_active && (
                        <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-bold text-emerald-800">
                          Active system election
                        </span>
                      )}
                    </div>
                    <p className="admin-election-date mt-1 text-xs text-slate-600">
                      {new Date(election.election_date).toLocaleString(
                        "en-NG",
                        {
                          dateStyle: "medium",
                          timeStyle: "short",
                        }
                      )}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={Boolean(election.is_active) || activatingElectionId !== null}
                      onClick={() => void activateElection(election)}
                      className="min-h-11 rounded-lg border border-teal-200 bg-teal-50 px-4 py-2 text-sm font-semibold text-teal-800 hover:bg-teal-100 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {activatingElectionId === election.id ? "Activating…" : election.is_active ? "Active election" : "Set as active"}
                    </button>
                    <button
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => setSelectedElection(String(election.id))}
                      className={`min-h-11 rounded-lg border px-4 py-2 text-sm font-semibold transition ${
                        isSelected
                          ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                          : "border-slate-200 text-[var(--workspace-ink)] hover:border-emerald-300 hover:bg-emerald-50"
                      }`}
                    >
                      {isSelected ? "Selected for assignment" : "Use for assignments"}
                    </button>
                    <button
                      type="button"
                      disabled={Boolean(election.is_active) || deletingElection}
                      onClick={() => { setDeleteTarget(election); setDeleteConfirmation(""); }}
                      className="flex min-h-11 items-center gap-2 rounded-lg border border-red-300 bg-red-50 px-4 py-2 text-sm font-semibold text-red-800 hover:bg-red-100 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <Trash2 size={16} /> Delete election
                    </button>
                    <button
                      type="button"
                      onClick={() => { setClearTarget(election); setClearConfirmation(""); }}
                      className="flex min-h-11 items-center gap-2 rounded-lg border border-red-200 px-4 py-2 text-sm font-semibold text-red-700 hover:bg-red-50"
                    >
                      <Trash2 size={16} /> Clear live data
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>


      {deleteTarget && (
        <ViewportPortal>
          <div className="viewport-popup z-50 bg-slate-950/60">
            <form role="dialog" aria-modal="true" aria-labelledby="delete-election-title" onSubmit={deleteElection} className="viewport-popup-panel w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl">
              <div className="flex items-center gap-3 text-red-700">
                <Trash2 size={24} />
                <h2 id="delete-election-title" className="text-lg font-bold">Delete election permanently</h2>
              </div>
              <p className="mt-4 text-sm text-slate-700">
                This removes <strong>{deleteTarget.name}</strong> from the election list. This action cannot be undone. Linked records prevent deletion and will not be automatically erased. The active election cannot be deleted.
              </p>
              <label className="mt-5 block text-sm font-medium text-slate-700">
                Type <strong>DELETE ELECTION</strong> to continue
                <input autoFocus value={deleteConfirmation} onChange={(event) => setDeleteConfirmation(event.target.value)} className={inputClass} autoComplete="off" />
              </label>
              <div className="mt-6 flex flex-wrap justify-end gap-3">
                <button type="button" disabled={deletingElection} onClick={() => { setDeleteTarget(null); setDeleteConfirmation(""); }} className="min-h-11 rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">Cancel</button>
                <button type="submit" disabled={deletingElection || deleteConfirmation !== "DELETE ELECTION"} className="flex min-h-11 items-center gap-2 rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50">
                  <Trash2 size={17} /> {deletingElection ? "Deleting…" : "Delete election"}
                </button>
              </div>
            </form>
          </div>
        </ViewportPortal>
      )}

      {clearTarget && (
        <ViewportPortal>
        <div className="viewport-popup z-50 bg-slate-950/60">
          <form role="dialog" aria-modal="true" aria-labelledby="clear-results-title" onSubmit={clearLiveResults} className="viewport-popup-panel w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-center gap-3 text-red-700">
              <Trash2 size={24} />
              <h2 id="clear-results-title" className="text-lg font-bold">Clear live election data</h2>
            </div>
            <p className="mt-4 text-sm text-slate-700">
              This permanently removes all submitted results, party votes, reviews, flags, public result sheets, and result-sheet evidence for <strong>{clearTarget.name}</strong>. The election, agents, assignments, polling units, and incidents will remain.
            </p>
            <label className="mt-5 block text-sm font-medium text-slate-700">
              Type <strong>CLEAR ELECTION RESULTS</strong> to continue
              <input
                autoFocus
                value={clearConfirmation}
                onChange={(event) => setClearConfirmation(event.target.value)}
                className={inputClass}
                autoComplete="off"
              />
            </label>
            <div className="mt-6 flex flex-wrap justify-end gap-3">
              <button type="button" disabled={clearingResults} onClick={() => { setClearTarget(null); setClearConfirmation(""); }} className="min-h-11 rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">
                Cancel
              </button>
              <button type="submit" disabled={clearingResults || clearConfirmation !== "CLEAR ELECTION RESULTS"} className="flex min-h-11 items-center gap-2 rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50">
                <Trash2 size={17} /> {clearingResults ? "Clearing…" : "Permanently clear data"}
              </button>
            </div>
          </form>
        </div>
        </ViewportPortal>
      )}


      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">

        <div className="mb-5 flex items-center gap-3"><CalendarDays size={23} className="text-emerald-600" /><h2 className="text-lg font-semibold text-slate-900">Create Election</h2></div>

        <form onSubmit={createElection} className="space-y-5">

          <label className="block text-sm font-medium text-slate-700">Election Name

            <input type="text" required maxLength={200} value={electionName} onChange={(event) => setElectionName(event.target.value)} placeholder="e.g. Rivers State Governorship Election" className={inputClass} />

          </label>

          <label className="block text-sm font-medium text-slate-700">Election Date and Time

            <input type="datetime-local" required value={electionDate} onChange={(event) => setElectionDate(event.target.value)} className={inputClass} />

          </label>

          <button type="submit" disabled={creating || !token} className="flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-3 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"><PlusCircle size={18} />{creating ? "Creating..." : "Create Election"}</button>

        </form>

      </section>



      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">

        <div className="mb-5 flex items-center gap-3"><Users size={23} className="text-emerald-600" /><h2 className="text-lg font-semibold text-slate-900">Assign Agent to Polling Unit</h2></div>

        <form onSubmit={assignAgent} className="space-y-5">

          <label className="block text-sm font-medium text-slate-700">Select Election

            <select required value={selectedElection} disabled={loadingOptions || assigning} onChange={(event) => setSelectedElection(event.target.value)} className={inputClass}>

              <option value="">Choose an election</option>

              {elections.map((election) => <option key={election.id} value={election.id}>{election.name}</option>)}

            </select>

          </label>



          <label className="block text-sm font-medium text-slate-700">Select LGA

            <select required value={selectedLga} disabled={loadingOptions || assigning} onChange={(event) => {

              setSelectedLga(event.target.value);

              setSelectedWard("");

              setSelectedPollingUnit("");

              

            }} className={inputClass}>

              <option value="">Choose an LGA</option>

              {RIVERS_LGAS.map((lga) => <option key={lga} value={lga}>{lga}</option>)}

            </select>

          </label>



          <label className="block text-sm font-medium text-slate-700">Select Ward

            <select required value={selectedWard} disabled={loadingOptions || loadingWards || assigning || !selectedLga || wards.length === 0} onChange={(event) => {

              setSelectedWard(event.target.value);

              setSelectedPollingUnit("");

              

            }} className={inputClass}>

              <option value="">{!selectedLga ? "Select an LGA first" : loadingWards ? "Loading wards..." : wards.length === 0 ? "No registered wards for this LGA" : "Choose a ward"}</option>

              {wards.map((ward) => <option key={ward} value={ward}>{ward}</option>)}

            </select>

          </label>

          {selectedLga && !loadingWards && !wardError && wards.length === 0 && (

            <p className="text-sm text-amber-700">No registered wards were returned for {selectedLga}. Check Ward Management.</p>

          )}



          {wardError && <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-red-700"><span>Unable to load wards: {wardError}</span><button type="button" onClick={() => setRefreshKey((value) => value + 1)} className="min-h-11 rounded-lg border border-red-200 px-3 font-semibold hover:bg-red-50">Retry</button></div>}
          {selectedWard && filteredPollingUnits.length === 0 && <p className="text-sm text-amber-700">No polling units registered for this ward.</p>}

          <label className="block text-sm font-medium text-slate-700">Select Polling Unit

            <select required value={selectedPollingUnit} disabled={loadingOptions || assigning || !selectedWard || filteredPollingUnits.length === 0} onChange={(event) => setSelectedPollingUnit(event.target.value)} className={inputClass}>

              <option value="">{!selectedWard ? "Select a ward first" : filteredPollingUnits.length === 0 ? "No polling units found" : "Choose a polling unit"}</option>

              {filteredPollingUnits.map((unit) => <option key={unit.id} value={unit.id}>{unit.name} ({unit.code})</option>)}

            </select>

          </label>



          <label className="block text-sm font-medium text-slate-700">Select Agent

            <select required value={selectedAgent} disabled={loadingOptions || assigning} onChange={(event) => setSelectedAgent(event.target.value)} className={inputClass}>

              <option value="">Choose an agent</option>

              {agents.map((agent) => <option key={agent.id} value={agent.id}>{agent.full_name} — {agent.email}</option>)}

            </select>

          </label>

          {agents.length === 0 && !loadingOptions && <p className="text-sm text-amber-700">No agent accounts were returned by the administration API.</p>}

          <div className="space-y-3">
            <button type="submit" aria-busy={assigning}
              disabled={assigning || loadingOptions || !selectedElection || !selectedLga || !selectedWard || !selectedPollingUnit || !selectedAgent}
              className="assign-agent-button flex min-h-11 items-center gap-2 rounded-xl px-5 py-3 text-sm font-semibold text-white transition-colors disabled:cursor-not-allowed disabled:opacity-60 aria-busy:cursor-wait">
              {assigning ? <LoaderCircle size={18} aria-hidden="true" className="motion-safe:animate-spin" /> : <Users size={18} aria-hidden="true" />}
              {assigning ? "Assigning agent…" : "Assign Agent"}
            </button>
            <div aria-live="polite">
              {assigning && <p className="sr-only">Submitting agent assignment.</p>}
              {assignmentFeedback && (
                <p className={`text-sm font-medium ${assignmentFeedback.type === "error" ? "text-red-700" : "text-emerald-700"}`}>
                  {assignmentFeedback.message}
                </p>
              )}
            </div>
          </div>

        </form>

      </section>

    </div>

  );

}
