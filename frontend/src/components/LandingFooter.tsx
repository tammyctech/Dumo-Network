import { ShieldCheck } from "lucide-react";
import { Link } from "react-router-dom";

const mapSource = "https://github.com/wmgeolab/geoBoundaries";

export default function LandingFooter() {
  return (
    <footer className="landing-footer">
      <div className="mx-auto max-w-7xl px-5 lg:px-8">
        <div className="landing-footer-grid">
          <div className="landing-footer-brand">
            <div className="flex items-center gap-3">
              <img src="/logos/polleye-dark.svg" alt="PollEye Election Monitoring" className="h-14 w-60 max-w-full object-contain object-left" />
            </div>
            <p className="mt-4">Rivers State’s election monitoring platform for real-time reporting, coverage tracking and unofficial results from all 23 LGAs.</p>
          </div>
          <nav aria-labelledby="footer-platform">
            <h2 id="footer-platform">Platform</h2>
            <ul>
              <li><Link to="/live-results">Live Results</Link></li>
              <li><Link to="/submit-result">Submit a result sheet</Link></li>
              <li><a href="/#results">Coverage map</a></li>
              <li><a href="/#updates">Field reports</a></li>
            </ul>
          </nav>
          <nav aria-labelledby="footer-resources">
            <h2 id="footer-resources">Resources</h2>
            <ul>
              <li><a href="/#methodology">How It Works</a></li>
              <li><a href={mapSource} target="_blank" rel="noreferrer">Map boundary source</a></li>
            </ul>
          </nav>
          <nav aria-labelledby="footer-involved">
            <h2 id="footer-involved">Get Involved</h2>
            <ul>
              <li><Link to="/activate-agent">Activate agent account</Link></li>
              <li><a href="/#report-incident">Report an Incident</a></li>
            </ul>
          </nav>
          <div className="landing-footer-notice">
            <h2 className="flex items-center gap-2"><ShieldCheck size={17} aria-hidden="true" /> About the results</h2>
            <p role="note" className="mt-4 rounded-lg border border-yellow-400/40 bg-yellow-50 px-3 py-2 text-[11px] font-medium leading-relaxed text-yellow-800 dark:bg-yellow-950/30 dark:text-yellow-300">PollEye does not declare election winners; Only Inec declare winners.</p>
          </div>
        </div>
        <div className="landing-footer-bottom">© {new Date().getFullYear()}. All Rights Reserved.</div>
      </div>
    </footer>
  );
}
