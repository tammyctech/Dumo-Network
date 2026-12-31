import { ShieldCheck } from "lucide-react";
import { Link } from "react-router-dom";
import BrandLogo from "./BrandLogo";

const mapSource = "https://github.com/wmgeolab/geoBoundaries";

export default function LandingFooter() {
  return (
    <footer className="landing-footer">
      <div className="mx-auto max-w-7xl px-5 lg:px-8">
        <div className="landing-footer-grid">
          <div className="landing-footer-brand">
            <div className="flex items-center gap-3">
              <BrandLogo alt="PollEye Election Monitoring" className="h-14 w-60 max-w-full object-contain object-left" />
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
              <li><Link to="/privacy">Privacy Policy</Link></li>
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
            <p role="note" className="mt-4 text-sm font-bold text-sky-700 dark:text-sky-400">PollEye does not declare election winners; only INEC does.</p>
          </div>
        </div>
        <div className="landing-footer-bottom">© {new Date().getFullYear()}. All Rights Reserved.</div>
      </div>
    </footer>
  );
}
