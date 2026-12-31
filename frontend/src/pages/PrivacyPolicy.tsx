import { Link } from "react-router-dom";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import BrandLogo from "../components/BrandLogo";

const sections = [
  { title: "1. Who this policy applies to", body: "This Privacy Policy explains how PollEye handles information when you visit the PollEye website, use its mobile application, create or manage an account, submit an election-monitoring report, or contact the monitoring team. It applies to public visitors, registered users, polling-unit agents and administrators." },
  { title: "2. Information we collect", body: "Depending on how you use PollEye, information may include account and contact details such as your name, email address and phone number; account role and polling-unit assignments; election reports and figures you submit; incident descriptions and supporting photographs or documents; messages and notification preferences; and technical information such as device identifiers, log data, security events and app activity. Information you choose to include in a report may identify you or other people." },
  { title: "3. How we use information", body: "We use information to create and secure accounts, assign and support authorised field users, receive and review polling-unit submissions, display monitoring coverage and provisional results, process incident reports, send service notifications, prevent misuse, troubleshoot the platform, maintain records and improve reliability. We may also use aggregated information to understand platform performance." },
  { title: "4. Public reports and sensitive information", body: "Some election-monitoring information, such as polling-unit identifiers, reported figures, report status and selected supporting material, may be displayed publicly to support transparency. Personal account details and private contact information are not intended for public display. Do not include passwords, financial details, national identification numbers or unnecessary personal information about voters or other individuals in report descriptions or uploaded files. Incident reports are not automatically published; access is restricted to authorised reviewers, subject to applicable law." },
  { title: "5. Cookies, device data and notifications", body: "The website and app may use essential session technologies, security logs and device identifiers to keep accounts working, protect the service and associate an app installation with its notification or community activity. If notification features are enabled, the platform may store your notification preferences and whether an item has been read. Your device and browser settings may allow you to control some cookies or notification permissions; disabling essential features may affect sign-in or app functionality." },
  { title: "6. When information may be shared", body: "We may make information available to authorised PollEye administrators and reviewers who need it to operate the service; to hosting, database, email, security and other technical providers that help deliver the platform; and where disclosure is required by law, a valid legal process or to protect users and the service. Public monitoring information may also be visible to anyone who visits the public results pages. We do not offer personal information for sale." },
  { title: "7. Storage, security and retention", body: "PollEye uses access controls and technical safeguards intended to protect information, including account authentication and security monitoring. No online service can guarantee absolute security. Information is kept for as long as reasonably needed for the purposes described in this policy, including election reporting, verification, audit, security and legal obligations. Retention periods may differ by record type. We may retain appropriately limited records where needed to resolve disputes, investigate misuse or comply with law." },
  { title: "8. Your choices and privacy requests", body: "You may ask to access, correct or request deletion of personal information associated with your account, or raise a concern about how information is handled. Some records may need to be retained for election-integrity, audit, security or legal reasons. To make a request, contact the PollEye team using the official contact details shown within the platform or through the organisation operating your account. We may need to verify your identity before responding." },
  { title: "9. Children and account eligibility", body: "PollEye is an election-monitoring service and is not designed for children to create field-agent or administrator accounts. Do not submit personal information about a child unless it is necessary, lawful and you are authorised to provide it. If you believe a child’s personal information has been submitted inappropriately, contact the PollEye team." },
  { title: "10. Third-party services and external links", body: "PollEye may rely on third-party infrastructure or link to external websites. Those providers and websites have their own privacy practices and terms. This policy does not govern services that PollEye does not control." },
  { title: "11. Changes to this policy", body: "We may update this policy when the platform or its data practices change. The latest version will be published on this page with an updated effective date. Continued use of PollEye after an update means you have had an opportunity to review the revised policy; where the law requires consent, we will seek it separately." },
  { title: "12. Contact", body: "For privacy questions, access or correction requests, or complaints, contact the PollEye team through the official contact channel provided in the platform or by the organisation responsible for your PollEye account. Please do not send passwords or sensitive identity documents in an ordinary email or public message." },
];

export default function PrivacyPolicy() {
  return (
    <main className="min-h-screen bg-[#F2F7F4] text-[#14231d]">
      <header className="border-b border-emerald-950/10 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-5 py-4 sm:px-8">
          <Link to="/" aria-label="PollEye home"><BrandLogo alt="PollEye" className="h-10 w-44 max-w-full object-contain object-left" /></Link>
          <Link to="/" className="inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-bold text-[#08784c] hover:bg-emerald-50"><ArrowLeft size={16}/> Back to home</Link>
        </div>
      </header>
      <div className="mx-auto max-w-4xl px-5 py-10 sm:px-8 sm:py-16">
        <div className="rounded-3xl border border-emerald-900/10 bg-white p-6 shadow-sm sm:p-10">
          <div className="flex items-center gap-2 text-sm font-bold text-[#008751]"><ShieldCheck size={18}/> Privacy and data protection</div>
          <h1 className="mt-4 text-3xl font-black tracking-tight sm:text-4xl">PollEye Privacy Policy</h1>
          <p className="mt-3 text-sm text-slate-500">Effective date: 31 December 2026</p>
          <p className="mt-6 rounded-xl bg-[#F2F7F4] p-4 text-sm leading-6 text-slate-700">PollEye supports election monitoring and public reporting. This policy explains what information may be collected, why it is used, when it may be shared and the choices available to you.</p>
          <div className="mt-8 space-y-8">
            {sections.map(section => <section key={section.title}>
              <h2 className="text-lg font-extrabold">{section.title}</h2>
              <p className="mt-2 text-sm leading-7 text-slate-600">{section.body}</p>
            </section>)}
          </div>
          <div className="mt-10 border-t border-slate-200 pt-6 text-sm leading-6 text-slate-500">This page is a general description of PollEye’s privacy practices and is not legal advice. The organisation operating PollEye should review and confirm this policy, its contact details, retention periods and applicable legal obligations before relying on it as its formal privacy notice.</div>
        </div>
      </div>
    </main>
  );
}
