import { partyColor } from "../constants/partyColors";
import { useEffect, useRef, useState } from "react";
import "./landingLive3d.css";

type Party = { party: string; votes: number };
const number = (n: number) => n.toLocaleString("en-NG");
function Counter({ value }: { value: number }) {
  const [shown, setShown] = useState(value);
  const previous = useRef(value);
  useEffect(() => {
    const start = previous.current;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      previous.current = value;
      setShown(value);
      return;
    }
    let frame = 0;
    let origin: number | undefined;
    const tick = (time: number) => {
      origin ??= time;
      const t = Math.min((time - origin) / 850, 1);
      setShown(Math.round(start + (value - start) * (1 - Math.pow(1 - t, 3))));
      if (t < 1) frame = requestAnimationFrame(tick);
      else previous.current = value;
    };
    frame = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(frame); previous.current = value; };
  }, [value]);
  return <>{number(shown)}</>;
}
export default function LandingLive3D({ parties, totalVotes, reports, coverage }: { parties: Party[]; totalVotes: number; reports: number; coverage: number | null }) {
  const maximum = Math.max(1, ...parties.map(p => p.votes));
  return (
    <div className="vw3d-scene">
      <div className="vw3d-halo" aria-hidden="true"/>
      <div className="vw3d-board">
        <div className="vw3d-top"><span><i/> LIVE RESULTS</span><small>RIVERS STATE</small></div>
        <div className="vw3d-stats">
          <div><small>Reported votes</small><strong><Counter value={totalVotes}/></strong></div>
          <div><small>Reports received</small><strong><Counter value={reports}/></strong></div>
          <div><small>Coverage</small><strong>{coverage == null ? "—" : coverage.toFixed(1)+"%"}</strong></div>
        </div>
        <div className="vw3d-chart" aria-label="Unofficial party vote totals">
          {parties.length ? parties.slice(0, 5).map((p) => (
            <div className="vw3d-column" key={p.party}>
              <div className="vw3d-value"><Counter value={p.votes}/></div>
              <div className="vw3d-bar-space"><div className="vw3d-bar" style={{"--bar-height": Math.max(3,p.votes/maximum*100)+"%", "--bar-color":partyColor(p.party)} as React.CSSProperties}><span/></div></div>
              <small title={p.party}>{p.party}</small>
            </div>
          )) : <div className="vw3d-empty">Waiting for submitted results<div className="vw3d-empty-bars"><i/><i/><i/></div></div>}
        </div>
        <p>Unofficial agent-submitted data · Not an INEC declaration</p>
      </div>
      <div className="vw3d-chip"><span>●</span> Live election intelligence</div>
    </div>
  );
}
