import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  FileImage,
  Send,
  UploadCloud,
  X,
} from "lucide-react";

import { useAuth } from "../context/AuthContext";
import ViewportPortal from "../components/ViewportPortal";
import { PartyLogo } from "../constants/partyLogos";
import { preparePhoto } from "../utils/photo";
import MissingPhotos from "../components/MissingPhotos";
import SubmissionSuccess from "../components/SubmissionSuccess";

const API_URL = import.meta.env.DEV
  ? (import.meta.env.VITE_API_URL || "http://127.0.0.1:8000").replace(/\/$/, "")
  : "";

type PartyResult = {
  party: string;
  name: string;
  votes: string;
};

type RegisteredParty = { acronym: string; name: string };

type AgentAssignment = {
  assignment_id: string;
  election: {
    id: number;
    name: string;
    election_date: string;
  };
  polling_unit: {
    id: number;
    code: string;
    name: string;
    lga: string;
    ward: string;
    state: string;
  };
};

type AssignmentsResponse = {
  state: string;
  total_assignments: number;
  assignments: AgentAssignment[];
  active_election: AgentAssignment["election"] | null;
};

type AdminElection = AgentAssignment["election"] & { is_active: boolean };
type AdminPollingUnit = AgentAssignment["polling_unit"] & { ward_number?: number | null };

type SubmissionResponse = {
  message: string;
  submission_id: number;
  election_id: number;
  polling_unit_id: number;
  submitted_by: number;
  data_type: string;
};

async function getApiError(response: Response): Promise<string> {
  try {
    const data = await response.json();

    if (typeof data.detail === "string") {
      return data.detail;
    }

    if (Array.isArray(data.detail)) {
      return data.detail
        .map((item: { msg?: string }) => item.msg || "Invalid input")
        .join(", ");
    }

    return data.message || `Request failed (${response.status})`;
  } catch {
    return `Request failed (${response.status})`;
  }
}

export default function AgentResults() {
  const { token, user } = useAuth();

  const [assignments, setAssignments] = useState<AgentAssignment[]>([]);
  const [activeElection, setActiveElection] = useState<AgentAssignment["election"] | null>(null);
  const [selectedAssignmentId, setSelectedAssignmentId] = useState("");
  const [adminPollingUnits, setAdminPollingUnits] = useState<AdminPollingUnit[]>([]);
  const [selectedPollingUnitId, setSelectedPollingUnitId] = useState("");
  const [selectedLga, setSelectedLga] = useState("");
  const [selectedWard, setSelectedWard] = useState("");

  const [loadingAssignments, setLoadingAssignments] = useState(true);
  const [assignmentError, setAssignmentError] = useState("");

  const [accreditedVoters, setAccreditedVoters] = useState("");
  const [validVotes, setValidVotes] = useState("");
  const [rejectedVotes, setRejectedVotes] = useState("");

  const [partyResults, setPartyResults] = useState<PartyResult[]>([]);
  const [currentPartyIndex, setCurrentPartyIndex] = useState(0);

  const [resultSheet, setResultSheet] = useState<File | null>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const [resultSheetPreview, setResultSheetPreview] = useState("");

  useEffect(() => {
    if (!resultSheet) {
      setResultSheetPreview("");
      return;
    }
    const previewUrl = URL.createObjectURL(resultSheet);
    setResultSheetPreview(previewUrl);
    return () => URL.revokeObjectURL(previewUrl);
  }, [resultSheet]);


  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [submissionPopup, setSubmissionPopup] = useState<{
    kind: "success" | "error";
    message: string;
  } | null>(null);

  const [savedSubmissionId, setSavedSubmissionId] = useState<number | null>(
    null
  );
  const [imageUploaded, setImageUploaded] = useState(false);
  const [submissionStep, setSubmissionStep] = useState(1);

  useEffect(() => {
    const message = success || error;
    if (!message) return;

    setSubmissionPopup({
      kind: success ? "success" : "error",
      message,
    });

    const timeout = window.setTimeout(() => {
      setSubmissionPopup(null);
    }, 6500);

    return () => window.clearTimeout(timeout);
  }, [error, success]);

  const selectedAssignment = user?.role === "admin"
    ? (() => {
        const election = activeElection;
        const pollingUnit = adminPollingUnits.find((item) => String(item.id) === selectedPollingUnitId);
        return election && pollingUnit
          ? { assignment_id: `admin:${election.id}:${pollingUnit.id}`, election, polling_unit: pollingUnit }
          : undefined;
      })()
    : assignments.find(
        (assignment) => String(assignment.assignment_id) === selectedAssignmentId
      );

  const adminLgas = useMemo(
    () => [...new Set(adminPollingUnits.map((unit) => unit.lga))].sort(),
    [adminPollingUnits]
  );
  const adminWards = useMemo(() => {
    const values = new Map<string, number | null | undefined>();
    for (const unit of adminPollingUnits.filter((item) => item.lga === selectedLga)) {
      values.set(unit.ward, unit.ward_number);
    }
    return [...values]
      .map(([name, number]) => ({ name, number }))
      .sort((a, b) =>
        (a.number ?? Number.MAX_SAFE_INTEGER) - (b.number ?? Number.MAX_SAFE_INTEGER) ||
        a.name.localeCompare(b.name, undefined, { numeric: true })
      );
  }, [adminPollingUnits, selectedLga]);
  const filteredAdminUnits = useMemo(
    () => adminPollingUnits.filter(
      (unit) => (!selectedLga || unit.lga === selectedLga) &&
        (!selectedWard || unit.ward === selectedWard)
    ),
    [adminPollingUnits, selectedLga, selectedWard]
  );

  const totalPartyVotes = partyResults.reduce(
    (total, result) => total + (Number(result.votes) || 0),
    0
  );

  // ==========================================
  // LOAD ASSIGNED ELECTIONS AND POLLING UNITS
  // ==========================================

  useEffect(() => {
    if (!token || !user || !["agent", "admin"].includes(user.role)) {
      setAssignments([]);
      setActiveElection(null);
      setSelectedAssignmentId("");
      setLoadingAssignments(false);
      return;
    }

    const role = user.role;
    const controller = new AbortController();

    async function loadAssignments() {
      setLoadingAssignments(true);
      setAssignmentError("");

      try {
        const headers = { Authorization: `Bearer ${token}` };
        const partiesResponse = await fetch(`${API_URL}/api/results/political-parties`, {
          headers,
          signal: controller.signal,
        });
        if (!partiesResponse.ok) throw new Error(await getApiError(partiesResponse));
        const partiesData: { parties: RegisteredParty[] } = await partiesResponse.json();
        setPartyResults(
          partiesData.parties.map((party) => ({
            party: party.acronym,
            name: party.name,
            votes: "",
          }))
        );
        setCurrentPartyIndex(0);
        if (role === "admin") {
          const [electionsResponse, unitsResponse] = await Promise.all([
            fetch(`${API_URL}/api/admin/elections`, { headers, signal: controller.signal }),
            fetch(`${API_URL}/api/admin/polling-units`, { headers, signal: controller.signal }),
          ]);
          if (!electionsResponse.ok) throw new Error(await getApiError(electionsResponse));
          if (!unitsResponse.ok) throw new Error(await getApiError(unitsResponse));
          const electionsData: { elections: AdminElection[] } = await electionsResponse.json();
          const unitsData = await unitsResponse.json();
          setActiveElection(electionsData.elections.find((election) => election.is_active) ?? null);
          setAdminPollingUnits(unitsData.polling_units ?? []);
        } else {
          const response = await fetch(`${API_URL}/api/agent/assignments`, {
            headers,
            signal: controller.signal,
          });
          if (!response.ok) throw new Error(await getApiError(response));
          const data: AssignmentsResponse = await response.json();
          if (data.state !== "Rivers") throw new Error("Only Rivers State assignments are supported.");
          const activeAssignments = data.assignments.filter(
            (assignment) => assignment.election.id === data.active_election?.id
          );
          setActiveElection(data.active_election ?? null);
          setAssignments(activeAssignments);
          setSelectedAssignmentId(
            activeAssignments.length === 1 ? String(activeAssignments[0].assignment_id) : ""
          );
        }
      } catch (err) {
        if (controller.signal.aborted) {
          return;
        }

        setAssignmentError(
          err instanceof Error
            ? err.message
            : "Unable to load agent assignments."
        );
      } finally {
        if (!controller.signal.aborted) {
          setLoadingAssignments(false);
        }
      }
    }

    loadAssignments();

    return () => controller.abort();
  }, [token, user?.role]);

  // ==========================================
  // PARTY RESULT MANAGEMENT
  // ==========================================

  function updatePartyVotes(index: number, value: string) {
    setPartyResults((previous) =>
      previous.map((result, currentIndex) =>
        currentIndex === index
          ? { ...result, votes: value }
          : result
      )
    );
  }

  function showNextParty() {
    setError("");
    setPartyResults((previous) => previous.map((result, index) =>
      index === currentPartyIndex && result.votes === ""
        ? { ...result, votes: "0" }
        : result
    ));
    setCurrentPartyIndex((index) => Math.min(partyResults.length - 1, index + 1));
  }

  async function chooseResultSheet(file: File | null) {
    if (!file) return;
    setError("");
    let photo: File;
    try {
      photo = await preparePhoto(file);
    } catch {
      setError("Your phone would not let the app read this photo. Take a new photo or choose another.");
      return;
    }
    if (photo.size > 5 * 1024 * 1024) {
      setError("Result sheet image must not exceed 5 MB.");
      return;
    }
    setResultSheet(photo);
  }

  // ==========================================
  // UPLOAD RESULT SHEET
  // ==========================================

  async function uploadResultSheet(
    submissionId: number,
    file: File
  ): Promise<void> {
    if (!token) {
      throw new Error("Your session has expired.");
    }

    const formData = new FormData();
    formData.append("file", file);

    const response = await fetch(
      `${API_URL}/api/results/${submissionId}/upload`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
        },
        body: formData,
      }
    );

    if (!response.ok) {
      throw new Error(await getApiError(response));
    }
  }

  // Names exactly which voter-figure box is empty or wrong.
  function goToPartyStep() {
    setError("");
    const boxes: [string, string][] = [["Accredited Voters", accreditedVoters], ["Valid Votes", validVotes], ["Rejected Votes", rejectedVotes]];
    const empty = boxes.filter(([, value]) => value.trim() === "").map(([label]) => label);
    if (empty.length) {
      setError(`Enter a value for ${empty.join(" and ")}.`);
      return;
    }
    const wrong = boxes.find(([, value]) => !/^\d+$/.test(value));
    if (wrong) {
      setError(`${wrong[0]} must be a whole number, 0 or more.`);
      return;
    }
    if (Number(validVotes) + Number(rejectedVotes) > Number(accreditedVoters)) {
      setError("Valid and rejected votes cannot exceed accredited voters.");
      return;
    }
    setSubmissionStep(4);
  }

  // ==========================================
  // SUBMIT RESULT
  // ==========================================

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setError("");
    setSuccess("");

    if (!token || !user || !["agent", "admin"].includes(user.role)) {
      setError("Only authenticated agents and administrators can submit results.");
      return;
    }

    if (!selectedAssignment) {
      setError(!activeElection ? "An administrator must activate an election from the dashboard before results can be submitted." : "A polling unit is required.");
      return;
    }

    if (!resultSheet) {
      setError("Upload or take a photo of the result sheet before entering the figures.");
      return;
    }

    if (
      accreditedVoters === "" ||
      validVotes === "" ||
      rejectedVotes === "" ||
      partyResults.some(
        (result) => !result.party.trim()
      )
    ) {
      setError("Complete all required result fields.");
      return;
    }

    const accredited = Number(accreditedVoters);
    const valid = Number(validVotes);
    const rejected = Number(rejectedVotes);

    const partyNames = partyResults.map((result) =>
      result.party.trim().toUpperCase()
    );

    if (new Set(partyNames).size !== partyNames.length) {
      setError("Each political party can appear only once.");
      return;
    }

    if (totalPartyVotes !== valid) {
      setError("Total party votes must equal valid votes.");
      return;
    }

    if (valid + rejected > accredited) {
      setError("Valid and rejected votes cannot exceed accredited voters.");
      return;
    }

    if (!["image/jpeg", "image/png"].includes(resultSheet.type)) {
        setError("Result sheet must be a JPEG or PNG image.");
        return;
      }

    if (resultSheet.size > 5 * 1024 * 1024) {
        setError("Result sheet must not exceed 5 MB.");
      return;
    }

    setSubmitting(true);

    try {
      // A repeated sheet is refused here, before any figures are saved.
      const photo = new FormData();
      photo.append("file", resultSheet);
      photo.append("election_id", String(selectedAssignment.election.id));
      photo.append("polling_unit_id", String(selectedAssignment.polling_unit.id));
      const check = await fetch(`${API_URL}/api/results/check-photo`, { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: photo });
      if (check.status === 409) {
        throw new Error(await getApiError(check));
      }

      const response = await fetch(`${API_URL}/api/results/submit`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          election_id: selectedAssignment.election.id,
          polling_unit_id: selectedAssignment.polling_unit.id,
          accredited_voters: accredited,
          valid_votes: valid,
          rejected_votes: rejected,
          party_results: partyResults.map((result) => ({
            party: result.party.trim(),
            votes: Number(result.votes),
          })),
        }),
      });

      if (!response.ok) {
        throw new Error(await getApiError(response));
      }

      const submission: SubmissionResponse = await response.json();

      setSavedSubmissionId(submission.submission_id);

      if (resultSheet) {
        try {
          await uploadResultSheet(submission.submission_id, resultSheet);
          setImageUploaded(true);
        } catch (uploadError) {
          setError(
            `Result figures were saved as submission #${submission.submission_id}, ` +
              "but the photograph could not be uploaded. " +
              (uploadError instanceof Error
                ? uploadError.message
                : "Upload failed.") +
              " You can retry the photograph below."
          );
          return;
        }
      }

      setSuccess(
        `Unofficial result saved successfully. Submission ID: ${submission.submission_id}.`
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to submit result."
      );
    } finally {
      setSubmitting(false);
    }
  }

  // ==========================================
  // RETRY PHOTOGRAPH UPLOAD
  // ==========================================

  async function retryImageUpload() {
    if (!savedSubmissionId || !resultSheet || imageUploaded) {
      return;
    }

    setSubmitting(true);
    setError("");
    setSuccess("");

    try {
      await uploadResultSheet(savedSubmissionId, resultSheet);

      setImageUploaded(true);
      setSuccess(
        `Result sheet uploaded for submission #${savedSubmissionId}.`
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Image upload failed."
      );
    } finally {
      setSubmitting(false);
    }
  }

  function startAnotherSubmission() {
    setSavedSubmissionId(null);
    setImageUploaded(false);
    setResultSheet(null);
    setAccreditedVoters("");
    setValidVotes("");
    setRejectedVotes("");
    setPartyResults((previous) => previous.map((party) => ({ ...party, votes: "" })));
    setCurrentPartyIndex(0);
    setSubmissionStep(1);
    setSuccess("");
    setError("");
    if (user?.role === "admin") setSelectedPollingUnitId("");
  }

  return (
    <div className="space-y-6">
      {submissionPopup && (
        <ViewportPortal>
        <div
          role={submissionPopup.kind === "error" ? "alert" : "status"}
          aria-live={submissionPopup.kind === "error" ? "assertive" : "polite"}
          className={`form-submission-popup is-${submissionPopup.kind}`}
        >
          {submissionPopup.kind === "success" ? (
            <CheckCircle2 size={22} aria-hidden="true" />
          ) : (
            <AlertCircle size={22} aria-hidden="true" />
          )}
          <div className="min-w-0 flex-1">
            <p className="form-submission-popup-title">
              {submissionPopup.kind === "success" ? "Submission successful" : "Submission failed"}
            </p>
            <p className="form-submission-popup-message">{submissionPopup.message}</p>
          </div>
          <button
            type="button"
            onClick={() => setSubmissionPopup(null)}
            aria-label="Dismiss message"
            className="form-submission-popup-close"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        </ViewportPortal>
      )}
      <h1 className="text-2xl font-bold text-slate-900">Submit Polling Unit Result</h1>

      <div className="results-unofficial-notice rounded-xl border p-4">
        <div className="flex gap-3">
          <AlertCircle
            size={20}
            className="results-unofficial-notice-icon shrink-0"
          />

          <p className="results-unofficial-notice-text text-sm">
            Results displayed and submitted through the PollEye
            Election Monitoring System are
            unofficial monitoring figures, not officially declared
            election results.
          </p>
        </div>
      </div>

      {token && !submitting && <MissingPhotos key={`${savedSubmissionId}-${imageUploaded}`} token={token} />}

      {assignmentError && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"
        >
          Unable to load assignments: {assignmentError}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"
        >
          {error}
        </div>
      )}

      {success && !imageUploaded && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-700"
        >
          <CheckCircle2 size={20} />
          {success}
        </div>
      )}

      {imageUploaded && selectedAssignment ? (
        <SubmissionSuccess
          result={{
            reference: savedSubmissionId,
            election: selectedAssignment.election.name,
            unitName: selectedAssignment.polling_unit.name,
            unitCode: selectedAssignment.polling_unit.code,
            accredited: Number(accreditedVoters),
            valid: Number(validVotes),
            rejected: Number(rejectedVotes),
            parties: partyResults.map((row) => ({ party: row.party, votes: Number(row.votes) })),
            photo: resultSheet,
          }}
          onAnother={startAnotherSubmission}
        />
      ) : (
      <form onSubmit={handleSubmit} className="space-y-6">

{submissionStep===1&&<>        {/* ASSIGNMENT SELECTION */}

        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="mb-5 text-lg font-semibold text-slate-900">
            {user?.role === "admin" ? "Election and Polling Unit" : "Assigned Election and Polling Unit"}
          </h2>

          {loadingAssignments && <p role="status" className="mb-4 text-sm text-slate-600">Loading the active election and polling units…</p>}

          {!loadingAssignments && !assignmentError && !activeElection && (
            <p role="status" className="mb-4 text-sm text-amber-700">
              An administrator must activate an election from the dashboard before results can be submitted.
            </p>
          )}

          {!loadingAssignments && activeElection && !selectedAssignment && (
            <p className="mb-4 text-sm text-[var(--workspace-ink)]">
              Active election <strong className="active-election-name">{activeElection.name}</strong>
            </p>
          )}

          {user?.role === "admin" && (
            <div className="grid gap-5 md:grid-cols-2">
              <label className="block text-sm font-medium text-slate-700">
                LGA
                <select
                  required
                  value={selectedLga}
                  disabled={loadingAssignments || submitting || savedSubmissionId !== null}
                  onChange={(event) => {
                    setSelectedLga(event.target.value);
                    setSelectedWard("");
                    setSelectedPollingUnitId("");
                  }}
                  className="mt-2 w-full rounded-xl border border-slate-300 px-4 py-3"
                >
                  <option value="">Select LGA</option>
                  {adminLgas.map((lga) => <option key={lga} value={lga}>{lga}</option>)}
                </select>
              </label>

              <label className="block text-sm font-medium text-slate-700">
                Ward
                <select
                  required
                  value={selectedWard}
                  disabled={!selectedLga || submitting || savedSubmissionId !== null}
                  onChange={(event) => {
                    setSelectedWard(event.target.value);
                    setSelectedPollingUnitId("");
                  }}
                  className="mt-2 w-full rounded-xl border border-slate-300 px-4 py-3"
                >
                  <option value="">Select ward</option>
                  {adminWards.map((ward) => (
                    <option key={ward.name} value={ward.name}>
                      {ward.number && !/^ward\s*\d+$/i.test(ward.name.trim())
                        ? `${ward.name} (Ward ${ward.number})`
                        : ward.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block text-sm font-medium text-slate-700">
                Polling Unit
                <select
                  required
                  value={selectedPollingUnitId}
                  disabled={!selectedWard || submitting || savedSubmissionId !== null}
                  onChange={(event) => setSelectedPollingUnitId(event.target.value)}
                  className="mt-2 w-full rounded-xl border border-slate-300 px-4 py-3"
                >
                  <option value="">Select polling unit</option>
                  {filteredAdminUnits.map((unit) => (
                    <option key={unit.id} value={unit.id}>{unit.code} · {unit.name}</option>
                  ))}
                </select>
              </label>
            </div>
          )}

          {user?.role === "agent" && assignments.length > 1 && <label className="block text-sm font-medium text-slate-700">
            Select an assigned polling unit

            <select
              required
              value={selectedAssignmentId}
              disabled={
                loadingAssignments ||
                submitting ||
                savedSubmissionId !== null
              }
              onChange={(event) =>
                setSelectedAssignmentId(event.target.value)
              }
              className="mt-2 w-full rounded-xl border border-slate-300 px-4 py-3"
            >
              <option value="">
                {loadingAssignments
                  ? "Loading assignments..."
                  : "Select your assigned polling unit"}
              </option>

              {assignments.map((assignment) => (
                <option
                  key={assignment.assignment_id}
                  value={assignment.assignment_id}
                >
                  {assignment.polling_unit.lga} /{" "}
                  {assignment.polling_unit.ward} /{" "}
                  {assignment.polling_unit.name}
                </option>
              ))}
            </select>
          </label>}

          {user?.role === "agent" && !loadingAssignments &&
            !assignmentError && activeElection &&
            assignments.length === 0 && (
              <p className="mt-3 text-sm text-amber-700">
                No polling units are assigned to your account yet.
                Contact your PollEye Election Monitoring System administrator.
              </p>
            )}

          {selectedAssignment && (
            <div className="mt-5 grid gap-4 rounded-xl bg-slate-50 p-4 text-sm md:grid-cols-2">
              <div>
                <span className="text-slate-500">Election</span>
                <p className="active-election-name font-semibold">
                  {selectedAssignment.election.name}
                </p>
              </div>

              <div>
                <span className="text-slate-500">Polling Unit</span>
                <p className="font-semibold">
                  {selectedAssignment.polling_unit.name}
                </p>
              </div>

              <div>
                <span className="text-slate-500">LGA</span>
                <p className="font-semibold">
                  {selectedAssignment.polling_unit.lga}
                </p>
              </div>

              <div>
                <span className="text-slate-500">Ward</span>
                <p className="font-semibold">
                  {selectedAssignment.polling_unit.ward}
                </p>
              </div>
            </div>
          )}
        </section>

<div className="mt-5 flex justify-end"><button type="button" disabled={!selectedAssignment||loadingAssignments||submitting} onClick={()=>setSubmissionStep(2)} className="rounded-xl bg-teal-700 px-6 py-3 font-bold text-white disabled:opacity-40">Next: Upload result sheet <ChevronRight className="ml-1 inline" size={18}/></button></div></>}

        {submissionStep===2&&<>        {/* RESULT SHEET FIRST — upload evidence before entering figures */}
        <section className="rounded-2xl border border-teal-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="flex items-start gap-3">
            <div className="rounded-xl bg-teal-50 p-3 text-teal-700"><FileImage size={25} /></div>
            <div>
              <h2 className="text-lg font-bold text-slate-900">Submit Result Sheet</h2>
              <p className="mt-1 text-sm text-slate-600">Upload a clear photo of the result sheet. AI-assisted checks will review it for originality and flag possible anomalies for further verification.</p>
            </div>
          </div>
          <input ref={cameraInputRef} aria-label="Take a result sheet photo" type="file" accept="image/jpeg,image/png" capture="environment" disabled={imageUploaded || submitting} onChange={(event) => { void chooseResultSheet(event.target.files?.[0] || null); event.target.value = ""; }} className="sr-only" />
          <input ref={galleryInputRef} aria-label="Choose result sheet from gallery" type="file" accept="image/jpeg,image/png" disabled={imageUploaded || submitting} onChange={(event) => { void chooseResultSheet(event.target.files?.[0] || null); event.target.value = ""; }} className="sr-only" />
          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            <button type="button" disabled={imageUploaded || submitting} onClick={() => cameraInputRef.current?.click()} className="flex min-h-14 items-center justify-center gap-2 rounded-xl border-2 border-teal-700 bg-white px-4 py-3 font-bold text-teal-800 transition hover:bg-teal-50 disabled:opacity-50"><Camera size={20} /> Take a photo</button>
            <button type="button" disabled={imageUploaded || submitting} onClick={() => galleryInputRef.current?.click()} className="flex min-h-14 items-center justify-center gap-2 rounded-xl border-2 border-teal-700 bg-white px-4 py-3 font-bold text-teal-800 transition hover:bg-teal-50 disabled:opacity-50"><UploadCloud size={20} /> Choose from gallery</button>
          </div>
          {!resultSheet && <p className="mt-3 text-center text-xs text-slate-500">JPEG or PNG · Maximum 5 MB · Required before entering scores</p>}
          {resultSheet && (
            <div className="mt-4 overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
              {resultSheetPreview && <img src={resultSheetPreview} alt="Selected result sheet preview" className="mx-auto max-h-[28rem] w-full object-contain" />}
              <p className="border-t border-slate-200 px-3 py-2 text-xs font-medium text-slate-600">{resultSheet.name}</p>
            </div>
          )}
          {imageUploaded && <p className="mt-3 text-sm font-semibold text-emerald-700">Result sheet photograph uploaded successfully.</p>}
        </section>

<div className="mt-5 flex justify-between gap-3"><button type="button" onClick={()=>setSubmissionStep(1)} className="rounded-xl border px-5 py-3 font-semibold">Back</button><button type="button" disabled={!resultSheet} onClick={()=>setSubmissionStep(3)} className="rounded-xl bg-teal-700 px-6 py-3 font-bold text-white disabled:opacity-40">Next: Enter voter figures <ChevronRight className="ml-1 inline" size={18}/></button></div></>}

        {submissionStep===3&&<>        {/* VOTER FIGURES */}

        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="mb-5 text-lg font-semibold text-slate-900">
            Voter Figures
          </h2>

          <div className="grid gap-5 md:grid-cols-3">
            {[
              {
                label: "Accredited Voters",
                value: accreditedVoters,
                setter: setAccreditedVoters,
              },
              {
                label: "Valid Votes",
                value: validVotes,
                setter: setValidVotes,
              },
              {
                label: "Rejected Votes",
                value: rejectedVotes,
                setter: setRejectedVotes,
              },
            ].map((field) => (
              <label
                key={field.label}
                className="block text-sm font-medium text-slate-700"
              >
                {field.label}

                <input
                  type="number"
                  min="0"
                  step="1"
                  disabled={savedSubmissionId !== null}
                  value={field.value}
                  onChange={(event) =>
                    field.setter(event.target.value)
                  }
                  className="mt-2 w-full rounded-xl border border-slate-300 px-4 py-3"
                />
              </label>
            ))}
          </div>
        </section>

        <div className="mt-5 flex justify-between gap-3"><button type="button" onClick={()=>setSubmissionStep(2)} className="rounded-xl border px-5 py-3 font-semibold">Back to result sheet</button><button type="button" onClick={goToPartyStep} className="rounded-xl bg-teal-700 px-6 py-3 font-bold text-white disabled:opacity-40">Next: Enter party votes <ChevronRight className="ml-1 inline" size={18}/></button></div>
</>}

{submissionStep===4&&<>
        {/* PARTY RESULTS */}

        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="mb-5">
            <h2 className="text-lg font-semibold text-slate-900">
              Political Party Votes
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Enter votes for one party, then select Next to continue.
            </p>
          </div>

          {partyResults.length === 0 ? (
            <p className="rounded-xl bg-amber-50 p-4 text-sm text-amber-800">
              Loading the INEC registered-party list…
            </p>
          ) : (
            <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-5 sm:p-6">
              <div className="mb-6 h-1.5 overflow-hidden rounded-full bg-slate-200" aria-hidden="true"><div className="h-full rounded-full bg-slate-700 transition-all" style={{width:`${((currentPartyIndex+1)/partyResults.length)*100}%`}}/></div>
              <div className="flex items-center gap-4">
                <PartyLogo party={partyResults[currentPartyIndex]?.party} name={partyResults[currentPartyIndex]?.name} className="h-16 w-16 sm:h-20 sm:w-20" />
                <div>
                  <p className="text-xs font-bold uppercase tracking-[0.16em] text-slate-500">
                    Party {currentPartyIndex + 1} of {partyResults.length}
                  </p>
                  <h3 className="mt-2 text-3xl font-black text-slate-950">
                    {partyResults[currentPartyIndex]?.party}
                  </h3>
                  <p className="mt-1 text-sm font-medium text-slate-700">
                    {partyResults[currentPartyIndex]?.name}
                  </p>
                </div>
              </div>

              <label className="mt-6 block text-sm font-semibold text-[var(--workspace-ink)]">
                Number of votes
                <input
                  key={currentPartyIndex}
                  autoFocus
                  type="number"
                  min="0"
                  step="1"
                  disabled={savedSubmissionId !== null}
                  aria-label={`${partyResults[currentPartyIndex]?.party} votes`}
                  placeholder="Leave empty to record 0"
                  value={partyResults[currentPartyIndex]?.votes ?? ""}
                  onChange={(event) => updatePartyVotes(currentPartyIndex, event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      showNextParty();
                    }
                  }}
                  className="mt-2 w-full rounded-xl border border-slate-300 bg-white px-4 py-4 text-xl font-bold outline-none focus:border-slate-500 focus:ring-2 focus:ring-slate-200"
                />
              </label>

              <div className="mt-5 flex justify-between gap-3">
                <button
                  type="button"
                  disabled={currentPartyIndex === 0 || savedSubmissionId !== null}
                  onClick={() => setCurrentPartyIndex((index) => Math.max(0, index - 1))}
                  className="inline-flex items-center gap-2 rounded-xl border bg-white px-4 py-3 text-sm font-semibold disabled:opacity-40"
                >
                  <ChevronLeft size={17} /> Back
                </button>
                <button
                  type="button"
                  disabled={savedSubmissionId !== null}
                  onClick={showNextParty}
                  className="inline-flex items-center gap-2 rounded-xl bg-slate-800 px-5 py-3 text-sm font-semibold text-white hover:bg-slate-900 disabled:opacity-40"
                >
                  {currentPartyIndex === partyResults.length - 1 ? "Finish" : "Next"}
                  {currentPartyIndex < partyResults.length - 1 && <ChevronRight size={17} />}
                </button>
              </div>
            </div>
          )}

          <p className="mt-3 text-xs text-slate-500">
            Enter one party at a time. Select Next with an empty field to record zero automatically.
          </p>

          <div className="mt-6 rounded-xl bg-slate-50 p-4">
            <div className="flex justify-between text-sm">
              <span>Total Party Votes</span>
              <strong>{totalPartyVotes.toLocaleString()}</strong>
            </div>

            <div className="mt-2 flex justify-between text-sm">
              <span>Valid Votes</span>
              <strong>
                {Number(validVotes || 0).toLocaleString()}
              </strong>
            </div>
          </div>
        </section>

        <div className="flex justify-start"><button type="button" onClick={()=>setSubmissionStep(3)} className="rounded-xl border px-5 py-3 font-semibold">Back to voter figures</button></div>

        {/* SUBMIT */}

        {savedSubmissionId === null ? (
          <button
            type="submit"
            disabled={
              submitting ||
              loadingAssignments ||
              !selectedAssignment ||
              !token ||
              !user ||
              !["agent", "admin"].includes(user.role)
            }
            className="submit-unofficial-result flex w-full items-center justify-center gap-3 rounded-xl px-6 py-4 font-semibold transition-all disabled:cursor-not-allowed"
          >
            <Send size={20} />
            {submitting ? "Submitting..." : "Submit Unofficial Result"}
          </button>
        ) : (
          <div className="rounded-xl border border-emerald-200 bg-white p-5">
            <p role="status" className="text-sm font-semibold text-[var(--workspace-ink)]">
              Result figures saved as submission #{savedSubmissionId}.
            </p>

            {!imageUploaded && resultSheet && (
              <button
                type="button"
                onClick={retryImageUpload}
                disabled={submitting}
                className="mt-4 rounded-xl bg-emerald-600 px-5 py-3 text-sm font-semibold text-white disabled:opacity-50"
              >
                {submitting ? "Uploading..." : "Retry Photograph Upload"}
              </button>
            )}

            <p className="mt-3 text-xs text-slate-500">
              Do not submit the same result figures again.
            </p>

            {(imageUploaded || !resultSheet) && (
              <button
                type="button"
                onClick={startAnotherSubmission}
                className="mt-4 rounded-xl border border-emerald-300 bg-emerald-50 px-5 py-3 text-sm font-semibold text-emerald-800 hover:bg-emerald-100"
              >
                Submit another polling-unit result
              </button>
            )}
          </div>
        )}
</>}
      </form>
      )}
    </div>
  );
}
