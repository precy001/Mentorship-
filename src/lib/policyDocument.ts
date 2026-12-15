/**
 * Mentorship+ Terms & Conditions and User Policy Pack, shown in the app (Policy & Guidelines) and accepted at sign-up.
 *
 * The text is the supplied "Digital Youth Mentorship Platform Terms & Conditions and User Policy Pack"
 * (DIGITAL_MENTORSHIP_PLATFORM_POLICY_DOCUMENT.pdf), word for word: schedules, sections, paragraphs and lists as
 * written. Only the page header and footer of the PDF are left out. The blanks in the original ([OFFICIAL EMAIL],
 * [PHONE] and so on) are written as {tokens} and filled from POLICY_DETAILS, so the details can be completed in one
 * place. A detail left empty is left out of the sentence it belongs to; a section that only applies when a detail is
 * set (marked `requires`) is hidden until it is.
 *
 * Changing the wording? Raise POLICY_VERSION: new sign-ups record the version they accepted.
 *
 * Kept free of React Native so it can be unit tested.
 */

/** Recorded with each acceptance at sign-up. */
export const POLICY_VERSION = "1.0";

export const POLICY_TITLE = "Digital Youth Mentorship Platform";
export const POLICY_SUBTITLE = "Terms & Conditions and User Policy Pack";

/** The details the original leaves blank. Empty = not known yet. */
export const POLICY_DETAILS = {
  council: "Igbogbo/Baiyeku LCDA",
  officialEmail: "info@dabyles.com.ng",
  officeAddress: "27, Obafemi Awolowo Way, Igbogbo",
  /** Official phone number, e.g. "+234 801 234 5678". */
  phone: "",
  /** Empty = the official email. */
  privacyEmail: "",
  /** Empty = the official email. */
  safeguardingEmail: "",
  /** Empty = the official email. */
  complaintsEmail: "",
  /** Name (or title) of the Data Protection Officer / Privacy Lead. */
  dataProtectionOfficer: "",
  /** The state whose laws also apply (Schedule I, section 19). Empty = Nigerian law only. */
  state: "Lagos State",
  /** e.g. "1 January 2027". */
  effectiveDate: "",
  /** Schedule IX optional marketing consent, "only if used": e.g. "email". Empty = not used, section hidden. */
  marketingChannels: "",
  /** Schedule IX other optional processing, "only if applicable". Empty = not used, section hidden. */
  optionalPurpose: "",
};

export type PolicyDetails = typeof POLICY_DETAILS;
export type PolicyBlock =
  | { type: "paragraph"; text: string }
  | { type: "bullets"; items: string[] }
  | { type: "numbered"; items: string[] }
  /** A statement people tick to accept (Schedule IX). */
  | { type: "statement"; text: string };
export type PolicySection = { title: string; blocks: PolicyBlock[]; requires?: keyof PolicyDetails };
export type PolicyPart = {
  id: string;
  /** "Schedule I" … */
  label: string;
  title: string;
  /** One line for the list of schedules (not part of the policy text). */
  summary: string;
  /** Shows the version line under the title, as the original does for Schedules I and II. */
  versioned: boolean;
  intro?: PolicyBlock[];
  sections: PolicySection[];
};

const PARTS: PolicyPart[] = [
  {
    "id": "terms",
    "label": "Schedule I",
    "title": "Terms and Conditions",
    "summary": "Eligibility, accounts, conduct, moderation and liability",
    "versioned": true,
    "sections": [
      {
        "title": "1. Operator and purpose",
        "blocks": [
          {
            "type": "paragraph",
            "text": "The Digital Youth Mentorship Platform (the “Platform” or “App”) is operated by Igbogbo/Baiyeku LCDA, Lagos, Nigeria (the “Council”, “we”, “us” or “our”), at 27, Obafemi Awolowo Way, Igbogbo. The Platform connects adult mentees with volunteer mentors and learning opportunities in vocational education, tertiary education, professional certification, entrepreneurship, sports business and creative arts business."
          },
          {
            "type": "paragraph",
            "text": "The Council must confirm its legal authority and approvals to operate the Platform. Nothing in these Terms creates or expands statutory powers that the Council does not otherwise possess."
          }
        ]
      },
      {
        "title": "2. Acceptance and documents",
        "blocks": [
          {
            "type": "paragraph",
            "text": "By registering, accessing or using the Platform, you agree to these Terms, the Privacy Notice and the applicable Codes and Policies in this pack. If you do not agree, do not use the Platform. Feature-specific notices or consents may also apply."
          }
        ]
      },
      {
        "title": "3. Eligibility — adults only",
        "blocks": [
          {
            "type": "paragraph",
            "text": "The Platform is exclusively for people aged 18 years or older. By registering, you confirm that you are at least 18 and that your information is accurate. Do not create an account for a minor or allow a minor to use your account. If the Council reasonably suspects an account belongs to someone under 18, it may restrict access while checking and close the account where appropriate. The Platform is not designed or authorised for children."
          }
        ]
      },
      {
        "title": "4. Registration and account security",
        "blocks": [
          {
            "type": "bullets",
            "items": [
              "Provide accurate, current and complete information and keep your profile updated.",
              "Use your own account; do not impersonate anyone or create misleading identities.",
              "Keep passwords and authentication details secure. Do not share credentials.",
              "Notify promptly about suspected account compromise or unauthorised access.",
              "The Council may request proportionate verification to confirm age, identity, mentor experience or protect users. The purpose and handling of requested information will be explained.",
              "The Council may refuse or restrict accounts for safety, fraud prevention, security or programme administration."
            ]
          }
        ]
      },
      {
        "title": "5. Mentor and mentee roles",
        "blocks": [
          {
            "type": "paragraph",
            "text": "A Mentor is an adult volunteering to share relevant experience, knowledge and guidance. A Mentee is an adult seeking guidance, learning support or development. Users may participate in one or both roles if permitted by the Council. Mentors are volunteers, not Council employees, agents or official representatives merely by joining. Unless expressly confirmed, the Council does not guarantee a mentor’s identity, qualifications, competence, suitability or professional standing."
          },
          {
            "type": "paragraph",
            "text": "Mentors must accurately describe their experience and remain within their competence. Mentees are responsible for evaluating guidance and deciding whether to act on it."
          }
        ]
      },
      {
        "title": "6. Free and voluntary service",
        "blocks": [
          {
            "type": "paragraph",
            "text": "Mentorship through the Platform is free and voluntary. Mentors must not demand, solicit or accept money, gifts, loans, commissions, investments, employment fees or other benefits in exchange for mentoring, introductions, preferential access or favourable treatment. Mentees must not offer such benefits. Report any solicitation through the Igbogbo/Baiyeku LCDA"
          },
          {
            "type": "paragraph",
            "text": "The Council does not currently charge for mentorship, matching, messaging or calls. Any future paid feature or change to this model must be lawfully approved, clearly disclosed in advance and introduced through revised terms. Users remain responsible for their own internet, device, transport and data costs. External courses, examinations or third-party services may charge separate fees; these are not Council mentorship fees."
          }
        ]
      },
      {
        "title": "7. Matching and mentoring arrangements",
        "blocks": [
          {
            "type": "bullets",
            "items": [
              "The Council may use interests, goals, sector, experience, availability, language and other relevant profile information to suggest or arrange matches.",
              "Matching may be manual, rule-based or AI-assisted. A match is a suggestion, not a guarantee of compatibility, quality, availability or results.",
              "Users may decline a match or request rematching through {requestChannel}. No user is required to continue a relationship that makes them uncomfortable.",
              "Mentors and mentees should agree goals, frequency, communication methods, boundaries and expected duration at the outset.",
              "The Council may pause, change or end a match for safety, conduct, conflict-of-interest, availability or operational reasons. It does not guarantee that every user will receive a match or a minimum number of sessions."
            ]
          }
        ]
      },
      {
        "title": "8. Messaging, voice and video calls",
        "blocks": [
          {
            "type": "bullets",
            "items": [
              "Use in-app communications primarily for legitimate mentoring and Platform purposes.",
              "Do not harass, threaten, stalk, exploit, intimidate, defraud or unlawfully discriminate against another user.",
              "Do not record, livestream, screenshot, reproduce, publish or distribute a private call or message without the knowledge and permission of participants, except where disclosure is legally required or necessary to report an immediate safety concern.",
              "Do not disclose another user’s contact details, address, identity documents, private messages, images or other personal information without permission or another lawful basis.",
              "Do not pressure users to move to personal numbers or external services. Communications outside the App may not be moderated or supported by the Council.",
              "Do not send unsolicited sexual content, explicit images, spam, malware, phishing links or deceptive commercial solicitations.",
              "The Council’s technical providers may process message/call data to deliver, secure and troubleshoot the service. Routine call recording should be disabled. Any recording, transcription or AI summarisation requires a clear prior notice and legally sufficient consent where required."
            ]
          }
        ]
      },
      {
        "title": "9. Prohibited conduct",
        "blocks": [
          {
            "type": "paragraph",
            "text": "You must comply with all Codes and Policies. In particular, you must not engage in harassment, bullying, threats, stalking, hate speech, sexual exploitation, coercion, unlawful discrimination, fraud, impersonation, financial solicitation, unlawful recruitment, political campaigning falsely claiming Council authority, infringement of intellectual property, unauthorised disclosure of confidential information, malware distribution, account intrusion, scraping or circumvention of safety restrictions."
          }
        ]
      },
      {
        "title": "10. Learning resources, progress and certificates",
        "blocks": [
          {
            "type": "paragraph",
            "text": "The Platform may provide curated resources, external course links, goal-setting, progress tracking and digital certificates. Resources are general learning materials. External providers remain responsible for their own courses and services. A Platform certificate, if offered, confirms only the participation or achievement stated on it; it is not automatically an accredited academic qualification, professional licence or guarantee of competence. Users must verify recognition with the relevant institution or regulator."
          }
        ]
      },
      {
        "title": "11. No professional advice or guaranteed outcomes",
        "blocks": [
          {
            "type": "paragraph",
            "text": "Mentorship is voluntary guidance and experience-sharing. Unless separately qualified and authorised, mentors are not providing regulated legal, medical, psychological, financial, investment, tax or immigration advice. Seek appropriately qualified professional advice where needed. No one guarantees employment, admission, promotion, funding, contracts, profits, certification, sporting or artistic success, or any other outcome. Users remain responsible for their own decisions and due diligence."
          }
        ]
      },
      {
        "title": "12. Privacy and personal information",
        "blocks": [
          {
            "type": "paragraph",
            "text": "The Council processes personal data under the Nigeria Data Protection Act 2023 and the Privacy Notice. Do not submit another person’s personal information without authority and a lawful basis. Avoid putting sensitive personal information in public profile fields or ordinary messages."
          }
        ]
      },
      {
        "title": "13. User content and intellectual property",
        "blocks": [
          {
            "type": "paragraph",
            "text": "You retain ownership of content you create, subject to third-party rights. You grant the Council a limited, non-exclusive, royalty-free permission to host, store, display, transmit, back up and process that content only as reasonably necessary to operate, secure, moderate and improve the Platform, administer the programme and meet legal obligations."
          },
          {
            "type": "paragraph",
            "text": "You must have permission to upload or share content and must not disclose confidential employer, client, patient, student or third-party material without authority. Platform software, branding, design and Council-created content belong to the Council or relevant rights holders. Mentors retain rights in their original materials; mentees may use materials for the mentoring purpose but must not republish or commercially exploit them without permission."
          }
        ]
      },
      {
        "title": "14. Moderation and Council intervention",
        "blocks": [
          {
            "type": "paragraph",
            "text": "The Council may review profiles, public posts, reports and other information where reasonably necessary to administer the service, protect users, investigate complaints, enforce these Terms, maintain security or comply with law. Access to private message or call content must be limited to what is necessary, proportionate and authorised. The Council may remove content, warn users, restrict features, pause matches, block contact, suspend or close accounts, preserve relevant records or refer suspected offences to competent authorities. Where safe and lawful, reasons and an appeal route will be provided."
          }
        ]
      },
      {
        "title": "15. Complaints and emergencies",
        "blocks": [
          {
            "type": "paragraph",
            "text": "Report misconduct, safety concerns, fraud, privacy concerns or technical issues through {reportChannels}. The App is not an emergency service and is not continuously monitored. For immediate danger or serious harm, contact the appropriate emergency service or law-enforcement authority directly."
          }
        ]
      },
      {
        "title": "16. Availability and third parties",
        "blocks": [
          {
            "type": "paragraph",
            "text": "The Council will take reasonable steps to maintain availability and security but does not guarantee uninterrupted or error-free service. The App may be unavailable for maintenance, upgrades, security incidents, network failures or events outside the Council’s reasonable control. Third-party websites, courses and infrastructure are subject to their own terms and privacy notices."
          }
        ]
      },
      {
        "title": "17. Suspension, closure and termination",
        "blocks": [
          {
            "type": "paragraph",
            "text": "You may stop using the Platform and request account closure through {requestChannel}. Closure does not automatically erase records the Council must retain for legal, security, audit, complaint-resolution or public-record purposes. The Council may suspend or terminate access for breach, safety concerns, fraud, legal requirements, security risks, prolonged inactivity or programme closure. Where appropriate, notice, reasons and a review route will be provided."
          }
        ]
      },
      {
        "title": "18. Disclaimers and liability",
        "blocks": [
          {
            "type": "paragraph",
            "text": "To the extent permitted by Nigerian law, the Platform is provided on an “as available” basis. The Council does not warrant that every profile, mentor, resource, match or external link will be suitable, accurate or available. Nothing excludes liability that cannot lawfully be excluded, including fraud, wilful misconduct or non-excludable statutory rights. Subject to that, the Council is not liable for indirect or consequential loss or outcomes arising from users’ independent decisions or interactions outside the Platform. This does not excuse the Council from its own legal, data-protection or public-law duties."
          }
        ]
      },
      {
        "title": "19. Changes, governing law and general",
        "blocks": [
          {
            "type": "paragraph",
            "text": "The Council may update these Terms for legal, security, feature or administrative reasons. Material changes will be notified with a revised version and effective date; fresh consent will be obtained where required. These Terms are governed by Nigerian law{stateLaw}. Disputes should first be raised through the Council’s complaints process, without preventing access to a competent court, regulator or authority. If a provision is unenforceable, the remainder continues to apply. Contact: {contact}."
          }
        ]
      }
    ]
  },
  {
    "id": "privacy",
    "label": "Schedule II",
    "title": "Privacy Notice",
    "summary": "What personal data is collected, why, who sees it and your rights",
    "versioned": true,
    "sections": [
      {
        "title": "1. Data controller and contact",
        "blocks": [
          {
            "type": "paragraph",
            "text": "Igbogbo/Baiyeku LCDA is the proposed data controller, subject to legal confirmation of the Nigerian Data Protection Commission Address."
          }
        ]
      },
      {
        "title": "2. Information collected",
        "blocks": [
          {
            "type": "bullets",
            "items": [
              "Account and identity information: name, username, age/date-of-birth confirmation, email, phone, login credentials stored securely and verification status.",
              "Profile and matching information: biography, education, skills, occupation, experience, sector interests, mentoring goals, availability, language and broad location where needed.",
              "Mentor verification: CV/profile, references, qualifications, professional membership/licence information where relevant and verification outcomes.",
              "Platform activity: login and usage logs, match history, session scheduling, attendance, progress entries, feedback, reports and support correspondence.",
              "Communications: message content and attachments, delivery information, call times, participant identifiers, connection data and diagnostics. The Council must specify administrator access and retention in the final notice.",
              "Technical data: IP address, device type, operating system, app version, crash logs, security events and cookie/SDK identifiers where applicable.",
              "Learning/community data: forum posts, event registrations, learning goals, achievements and certificate details where those features are enabled."
            ]
          },
          {
            "type": "paragraph",
            "text": "The Platform should not request sensitive personal data unless genuinely necessary, a lawful basis and safeguards exist, and users receive a specific notice. Users should avoid placing sensitive data in public profiles or ordinary messages."
          }
        ]
      },
      {
        "title": "3. Purposes and lawful bases",
        "blocks": [
          {
            "type": "paragraph",
            "text": "The Council will document an appropriate lawful basis under the Nigeria Data Protection Act 2023 for each purpose. Depending on the Council’s legal status and activity, this may include public interest/official authority, legal obligation, steps requested by the user, legitimate interests where legally available and balanced, or consent. Consent must not be used as a blanket basis for every activity."
          },
          {
            "type": "bullets",
            "items": [
              "Create and administer accounts, confirm adult eligibility and protect account security.",
              "Build profiles and suggest or administer mentor–mentee matches.",
              "Enable messaging, voice/video calls, scheduling, notifications and support.",
              "Provide learning resources, track goals/progress and issue certificates if offered.",
              "Moderate content, investigate reports, prevent abuse and enforce Platform rules.",
              "Evaluate programme performance using aggregated or de-identified statistics where possible.",
              "Maintain service reliability, troubleshoot, protect systems and meet legal/audit duties."
            ]
          },
          {
            "type": "paragraph",
            "text": "Where consent is the lawful basis, it must be specific, informed, freely given, affirmative and withdrawable. Optional consent should be separate from acceptance of the Terms. Refusal of optional consent should not prevent access to unrelated core features."
          }
        ]
      },
      {
        "title": "4. Matching and automated tools",
        "blocks": [
          {
            "type": "paragraph",
            "text": "Rule-based or AI-assisted matching may use relevant profile information and preferences. The Council should explain the main factors, avoid unnecessary or discriminatory variables, monitor for unfair outcomes and provide a way to correct information or request human review. The Council will not make solely automated decisions with legal or similarly significant effects unless the statutory conditions and safeguards are met."
          }
        ]
      },
      {
        "title": "5. Disclosures and service providers",
        "blocks": [
          {
            "type": "paragraph",
            "text": "Data may be accessed by authorised Council officers; matched mentors/mentees to the extent needed for mentoring; hosting, messaging, voice/video, analytics, verification and technical-support providers acting under written instructions; professional advisers and auditors; and regulators, courts or law-enforcement bodies where legally required. The Council should disclose material provider categories and use contracts covering confidentiality, security, sub-processors, deletion/return and audit."
          }
        ]
      },
      {
        "title": "6. International transfers",
        "blocks": [
          {
            "type": "paragraph",
            "text": "Some vendors or infrastructure may process/store data outside Nigeria. Before transfer, the Council will assess and implement a transfer mechanism and safeguards permitted by the Nigeria Data Protection Act 2023, including adequacy or contractual safeguards where applicable. The final notice should identify relevant countries/regions and safeguards where required."
          }
        ]
      },
      {
        "title": "7. Retention",
        "blocks": [
          {
            "type": "paragraph",
            "text": "Data will be retained only as long as necessary for the stated purposes, legal obligations, security, audit and legal claims. Before launch, the Council must approve and publish a retention schedule. The following are categories requiring a defined period, not fixed legal periods:"
          },
          {
            "type": "bullets",
            "items": [
              "Account/profile data: active account period plus a defined closure period for complaints and programme records.",
              "Messages/attachments: only as long as operationally necessary; explain user deletion and backup behaviour.",
              "Call content: no routine recording. If introduced, define a short purpose-specific retention period and obtain required notice/consent.",
              "Call metadata/security logs: a documented period proportionate to security and troubleshooting.",
              "Complaints/safeguarding records: restricted-access retention based on safety, legal claims and audit requirements.",
              "Aggregated anonymous statistics: may be kept longer if individuals cannot reasonably be identified."
            ]
          },
          {
            "type": "paragraph",
            "text": "Data no longer needed will be securely deleted, anonymised or otherwise disposed of. Backups may expire through the documented backup cycle."
          }
        ]
      },
      {
        "title": "8. Your rights",
        "blocks": [
          {
            "type": "paragraph",
            "text": "Subject to statutory conditions and exemptions, you may request information/access, a copy, correction, erasure, restriction, object to processing, withdraw consent where consent is the basis, receive portable data where applicable, and complain to the Nigeria Data Protection Commission. Send requests to {privacyEmail}. The Council may verify identity and will respond within the period required by law. Some information may lawfully need to be retained."
          }
        ]
      },
      {
        "title": "9. Security and breaches",
        "blocks": [
          {
            "type": "paragraph",
            "text": "The Council will use appropriate technical and organisational measures, including role-based access, least privilege, secure authentication, encryption in transit, protected backups, staff confidentiality, vendor due diligence, logging and incident response. No system is completely secure. Breaches will be assessed and notified to the Commission and affected individuals where and within the timeframe required by law."
          }
        ]
      },
      {
        "title": "10. Adult-only service, cookies and contact",
        "blocks": [
          {
            "type": "paragraph",
            "text": "The Platform is for adults 18+. If the Council becomes aware that a minor has registered, it will restrict access, assess the situation and handle or delete data as required by law. If cookies, SDKs, push services or analytics are used, the Council will explain their purposes, providers and controls; non-essential tracking will not be enabled without consent where required. Privacy contact: {privacyContact}. Users may also complain to the Nigeria Data Protection Commission."
          }
        ]
      }
    ]
  },
  {
    "id": "mentor-code",
    "label": "Schedule III",
    "title": "Mentor Code of Conduct",
    "summary": "What every mentor agrees to",
    "versioned": false,
    "intro": [
      {
        "type": "paragraph",
        "text": "Acceptance of this Code is a condition of mentor participation."
      }
    ],
    "sections": [
      {
        "title": "1. Integrity and competence",
        "blocks": [
          {
            "type": "paragraph",
            "text": "Be truthful about identity, experience, qualifications, licences and affiliations. Do not claim expertise or Council endorsement you do not have. Mentor within your competence and refer users to qualified professionals where appropriate."
          }
        ]
      },
      {
        "title": "2. Respect and inclusion",
        "blocks": [
          {
            "type": "paragraph",
            "text": "Treat mentees with dignity. Do not discriminate, bully, threaten, humiliate, harass or retaliate."
          }
        ]
      },
      {
        "title": "3. Boundaries",
        "blocks": [
          {
            "type": "paragraph",
            "text": "Keep the relationship focused on agreed learning and development goals. Do not pursue sexual or exploitative relationships, make unwanted advances, request intimate images or use authority to pressure a mentee."
          }
        ]
      },
      {
        "title": "4. No financial exploitation",
        "blocks": [
          {
            "type": "paragraph",
            "text": "Do not request or accept money, gifts, loans, commissions, investments, employment fees or other benefits in exchange for mentoring, introductions or preferential treatment."
          }
        ]
      },
      {
        "title": "5. Confidentiality",
        "blocks": [
          {
            "type": "paragraph",
            "text": "Keep mentee information confidential. Do not disclose personal stories, messages, documents or contact details without permission, unless legally required or necessary to address serious safety concerns."
          }
        ]
      },
      {
        "title": "6. Safe communications",
        "blocks": [
          {
            "type": "paragraph",
            "text": "Use approved App tools where possible. Do not record or distribute calls without participant knowledge and permission. Do not pressure mentees to move to private channels."
          }
        ]
      },
      {
        "title": "7. Conflicts of interest",
        "blocks": [
          {
            "type": "paragraph",
            "text": "Disclose financial, employment, family, business or other interests that may affect impartiality. Do not recruit mentees for personal commercial or political gain."
          }
        ]
      },
      {
        "title": "8. Reliability",
        "blocks": [
          {
            "type": "paragraph",
            "text": "Agree realistic goals and availability, attend punctually, give notice of cancellations and communicate respectfully."
          }
        ]
      },
      {
        "title": "9. Advice and referrals",
        "blocks": [
          {
            "type": "paragraph",
            "text": "Do not present mentorship as regulated professional advice unless separately qualified and authorised. Do not guarantee outcomes."
          }
        ]
      },
      {
        "title": "10. Reporting",
        "blocks": [
          {
            "type": "paragraph",
            "text": "Promptly report abuse, harassment, exploitation, fraud, threats, under-18 participation or serious breaches through {reportingChannel}. Cooperate honestly with investigations."
          }
        ]
      },
      {
        "title": "11. Council action",
        "blocks": [
          {
            "type": "paragraph",
            "text": "The Council may warn, retrain, suspend, remove or refer a mentor where necessary. A mentor may seek review under the complaints procedure."
          }
        ]
      }
    ]
  },
  {
    "id": "mentee-code",
    "label": "Schedule IV",
    "title": "Mentee Code of Conduct",
    "summary": "What every mentee agrees to",
    "versioned": false,
    "sections": [
      {
        "title": "1. Respectful engagement",
        "blocks": [
          {
            "type": "paragraph",
            "text": "Treat mentors, other mentees, Council staff and users respectfully. Do not harass, threaten, bully, discriminate or retaliate."
          }
        ]
      },
      {
        "title": "2. Honest participation",
        "blocks": [
          {
            "type": "paragraph",
            "text": "Provide accurate identity, interests, goals and experience. Do not impersonate others, falsify achievements or misuse accounts."
          }
        ]
      },
      {
        "title": "3. Voluntary relationship",
        "blocks": [
          {
            "type": "paragraph",
            "text": "You may decline a match, request rematching, pause or end a relationship. Communicate respectfully and report safety concerns."
          }
        ]
      },
      {
        "title": "4. No improper benefits",
        "blocks": [
          {
            "type": "paragraph",
            "text": "Do not offer money, gifts, loans, commissions, investments or other benefits for mentorship or preferential treatment. Report any such request."
          }
        ]
      },
      {
        "title": "5. Confidentiality",
        "blocks": [
          {
            "type": "paragraph",
            "text": "Do not publish or share mentors’ or users’ private messages, recordings, documents, contact details or personal information without permission or lawful basis."
          }
        ]
      },
      {
        "title": "6. Appropriate communication",
        "blocks": [
          {
            "type": "paragraph",
            "text": "Use messages and calls for mentoring. Do not send spam, explicit material, threats, malware, deceptive links or unsolicited commercial requests. Do not record calls without participant knowledge and permission."
          }
        ]
      },
      {
        "title": "7. Personal responsibility",
        "blocks": [
          {
            "type": "paragraph",
            "text": "Evaluate advice, verify important information and seek qualified advice where needed. Do not assume the mentor or Council guarantees outcomes."
          }
        ]
      },
      {
        "title": "8. Participation",
        "blocks": [
          {
            "type": "paragraph",
            "text": "Set realistic goals, attend agreed sessions, give notice of cancellations and provide constructive feedback. Do not falsify progress or achievements."
          }
        ]
      },
      {
        "title": "9. Reporting",
        "blocks": [
          {
            "type": "paragraph",
            "text": "Report misconduct, safety concerns, fraud or privacy incidents promptly and cooperate honestly with Council enquiries."
          }
        ]
      }
    ]
  },
  {
    "id": "acceptable-use",
    "label": "Schedule V",
    "title": "Acceptable Use and Community Rules",
    "summary": "What is and is not allowed, and how it is moderated",
    "versioned": false,
    "sections": [
      {
        "title": "Permitted use",
        "blocks": [
          {
            "type": "bullets",
            "items": [
              "Share relevant learning resources, experience, constructive feedback and opportunities supporting mentorship.",
              "Use respectful language and accurate information.",
              "Share only material you own or are authorised to use.",
              "Respect privacy, boundaries, time and choices.",
              "Use report and block tools in good faith."
            ]
          }
        ]
      },
      {
        "title": "Prohibited use",
        "blocks": [
          {
            "type": "bullets",
            "items": [
              "Harassment, bullying, threats, stalking, hate speech, discriminatory abuse or retaliation.",
              "Sexual harassment, unwanted advances, exploitation, coercion or requests for intimate images.",
              "Fraud, impersonation, phishing, scams, pyramid/Ponzi schemes, unlawful fundraising or investment solicitation.",
              "Unsolicited advertising, spam or political campaigning falsely claiming to represent the Council.",
              "Malware, malicious links, unlawful material, intellectual-property infringement or disclosure of confidential information.",
              "Doxxing, publishing private conversations or sharing another user's location/contact details without permission.",
              "Account intrusion, scraping, disruption, bypassing security or circumventing a suspension.",
              "Using the Platform to arrange unlawful activities or obtain unfair academic, professional or commercial advantage."
            ]
          }
        ]
      },
      {
        "title": "Moderation",
        "blocks": [
          {
            "type": "paragraph",
            "text": "The Council may use reports, automated detection, limited human review and security monitoring. Automated flags are not conclusive proof. Serious or contested decisions should receive trained human review. Possible actions include content removal, warning, feature restriction, match pause, contact restriction, temporary suspension, permanent removal or referral to an authority. Measures should be proportionate; where safe and lawful, users should receive reasons and an appeal route."
          }
        ]
      }
    ]
  },
  {
    "id": "safeguarding",
    "label": "Schedule VI",
    "title": "Safeguarding, Reporting and User Safety Policy",
    "summary": "How safety concerns are reported and handled",
    "versioned": false,
    "sections": [
      {
        "title": "1. Purpose and scope",
        "blocks": [
          {
            "type": "paragraph",
            "text": "This Policy explains how the Council prevents, receives, assesses and responds to abuse, harassment, exploitation, threats, coercion, fraud, discrimination and other risks arising through the adult-only Platform."
          }
        ]
      },
      {
        "title": "2. Principles",
        "blocks": [
          {
            "type": "bullets",
            "items": [
              "Take reports seriously and respond without discrimination or retaliation.",
              "Prioritise immediate safety; refer emergencies to appropriate emergency services or law enforcement.",
              "Use a survivor-centred, confidential and proportionate approach.",
              "Share information only with staff or authorities who need it for safety, investigation or legal compliance.",
              "Keep accurate, access-controlled records.",
              "Do not promise absolute confidentiality where disclosure may be required to prevent serious harm or comply with law.",
              "Treat the person complained about fairly and allow an appropriate response, subject to safety and legal restrictions."
            ]
          }
        ]
      },
      {
        "title": "3. Reporting channels",
        "blocks": [
          {
            "type": "paragraph",
            "text": "Reports may be made through {safeguardingChannels}. Provide a discreet route, report-user and block/prevent-contact functions. Anonymous reports may be accepted, although investigation may be limited."
          }
        ]
      },
      {
        "title": "4. Triage and response",
        "blocks": [
          {
            "type": "numbered",
            "items": [
              "Immediate danger or credible threat of serious harm: advise the reporter to contact emergency services/law enforcement immediately; alert the Safeguarding Lead; take urgent proportionate platform measures.",
              "Serious allegations (sexual exploitation, threats, stalking, coercion, financial exploitation or credible violence): consider pausing contact/match, preserve relevant records, refer to the Safeguarding Lead and legal adviser, and consider external referral where required or appropriate.",
              "Non-urgent misconduct or boundary concerns: acknowledge, assess, gather proportionate information, consider mediation only if safe, and decide on warning, rematching or restriction.",
              "Technical or privacy incident: refer to the data-protection/technical incident process and preserve logs securely."
            ]
          },
          {
            "type": "paragraph",
            "text": "Suggested service target: acknowledge routine reports within two working days and provide an initial assessment/update within five working days. These are operational targets, not a guarantee and not a substitute for urgent action."
          }
        ]
      },
      {
        "title": "5. Interim measures and evidence",
        "blocks": [
          {
            "type": "paragraph",
            "text": "The Council may pause a match, block contact, disable features, restrict an account or preserve evidence while a report is assessed. Interim measures are precautionary and do not establish that an allegation is proven. Preserve only information reasonably necessary; restrict access; retain under the approved schedule; do not forward evidence outside authorised channels."
          }
        ]
      },
      {
        "title": "6. Calls and physical meetings",
        "blocks": [
          {
            "type": "paragraph",
            "text": "Routine call recording should be disabled. If recording is introduced, give clear notice and obtain legally sufficient consent before recording starts. Participants may end a call at any time and should be able to report/block without confronting the other user."
          },
          {
            "type": "paragraph",
            "text": "The Platform is designed for digital mentoring. If users independently arrange an in-person meeting, they should choose a public venue, tell a trusted person, arrange their own transport and avoid sharing home addresses. The Council does not supervise private meetings unless it expressly organises an official event with separate safety arrangements."
          }
        ]
      },
      {
        "title": "7. Adult-only rule and staff",
        "blocks": [
          {
            "type": "paragraph",
            "text": "If a user appears under 18, restrict the account pending assessment, avoid unnecessary collection/circulation of information and take steps required by law. Do not conduct informal interviews of suspected minors through the App. Appoint a Safeguarding Lead and deputy, train moderators and review this Policy annually and after serious incidents."
          }
        ]
      }
    ]
  },
  {
    "id": "complaints",
    "label": "Schedule VII",
    "title": "Complaints, Moderation and Appeals Procedure",
    "summary": "How to complain and appeal a decision",
    "versioned": false,
    "sections": [
      {
        "title": "1. Scope",
        "blocks": [
          {
            "type": "paragraph",
            "text": "Complaints may concern matching, conduct, harassment, discrimination, privacy, content moderation, suspension, technical access, certificates or programme administration."
          }
        ]
      },
      {
        "title": "2. How to complain",
        "blocks": [
          {
            "type": "paragraph",
            "text": "Use {complaintsChannel}. Include account/reference, what happened, when and the outcome sought. Avoid unnecessary sensitive information. Emergencies must be referred to emergency services."
          }
        ]
      },
      {
        "title": "3. Acknowledgement and assessment",
        "blocks": [
          {
            "type": "paragraph",
            "text": "The Council should acknowledge within two working days where practicable, assign an officer, assess urgency and conflicts, and explain next steps. Reassign complaints involving the assigned officer."
          }
        ]
      },
      {
        "title": "4. Investigation",
        "blocks": [
          {
            "type": "paragraph",
            "text": "Review relevant records, request information and consult advisers where needed. Investigations should be impartial, proportionate, confidential and timely. Give parties a fair opportunity to respond subject to safety, privacy and legal restrictions."
          }
        ]
      },
      {
        "title": "5. Outcome",
        "blocks": [
          {
            "type": "paragraph",
            "text": "Possible outcomes include dismissal, upholding all/part, corrective action, apology, rematching, warning, content removal, feature restriction, suspension, termination, process improvement or referral to an authority. Explain reasons to the extent lawful."
          }
        ]
      },
      {
        "title": "6. Appeal",
        "blocks": [
          {
            "type": "paragraph",
            "text": "A user may request review within 14 calendar days, explaining why the decision should be reconsidered. A different officer should review where practicable. Aim to decide within 15 working days or provide an update."
          }
        ]
      },
      {
        "title": "7. External rights",
        "blocks": [
          {
            "type": "paragraph",
            "text": "This process does not prevent contact with the Nigeria Data Protection Commission, law enforcement, a regulator, court or other competent authority. No retaliation for good-faith reports."
          }
        ]
      }
    ]
  },
  {
    "id": "governance",
    "label": "Schedule VIII",
    "title": "Administrator and Governance Policy",
    "summary": "Roles, access and accountability for staff",
    "versioned": false,
    "sections": [
      {
        "title": "1. Governance roles",
        "blocks": [
          {
            "type": "bullets",
            "items": [
              "Council Sponsor/Approving Authority: lawful programme authority, budget approval, oversight and accountability.",
              "Programme Administrator: onboarding, matching workflow, programme communications and operational reporting.",
              "Safeguarding Lead: receives and coordinates safety reports and urgent protective action.",
              "Complaints Officer: manages complaints, investigations, decisions and appeals; avoids conflicts of interest.",
              "Data Protection Officer/Privacy Lead: advises on lawful processing, privacy notices, rights requests, DPIAs, vendor arrangements and breaches.",
              "Technical Administrator: systems, access controls, backups, logs and vendor support; no access to content except where authorised and necessary.",
              "Monitoring and Evaluation Officer: prepares aggregated programme reports and avoids unnecessary personal-data use."
            ]
          }
        ]
      },
      {
        "title": "2. Access and security",
        "blocks": [
          {
            "type": "bullets",
            "items": [
              "Use individual staff accounts, multi-factor authentication where available and role-based access.",
              "Grant minimum access necessary; review permissions regularly and when staff roles change.",
              "Prohibit shared administrator passwords and unauthorised exports of user lists, messages or reports.",
              "Log privileged access and review unusual activity.",
              "Remove access promptly when staff or contractors leave or no longer need it."
            ]
          }
        ]
      },
      {
        "title": "3. Matching, accountability and vendors",
        "blocks": [
          {
            "type": "paragraph",
            "text": "Matching criteria must be relevant, documented and periodically reviewed. Avoid protected or sensitive characteristics unless lawful, justified and transparent. Provide correction, decline-match and human-review routes. Maintain approval records, vendor registers, risk registers, incident logs, complaints records and retention schedules. Public reports should use aggregate or de-identified information wherever possible."
          },
          {
            "type": "paragraph",
            "text": "Cloud, communication, analytics, verification and content providers must undergo due diligence and be bound by written terms. Sponsors must not receive personal data or direct access to mentees as a condition of sponsorship. Sponsorship must not compromise free access, impartial matching or safety."
          }
        ]
      },
      {
        "title": "4. Review",
        "blocks": [
          {
            "type": "paragraph",
            "text": "Review this Policy annually and after material product, legal or operational changes or a serious incident."
          }
        ]
      }
    ]
  },
  {
    "id": "consent",
    "label": "Schedule IX",
    "title": "Onboarding Acknowledgements and Consent Wording",
    "summary": "The statements accepted when joining",
    "versioned": false,
    "intro": [
      {
        "type": "paragraph",
        "text": "Use separate, unticked controls where affirmative consent is required. Do not bundle optional consent with acceptance of the Terms."
      }
    ],
    "sections": [
      {
        "title": "Required age and terms acknowledgement",
        "blocks": [
          {
            "type": "statement",
            "text": "I confirm that I am at least 18 years old, the information I have supplied is accurate, and I have read and agree to the Platform Terms and Conditions and applicable User Codes and Policies."
          }
        ]
      },
      {
        "title": "Privacy notice acknowledgement",
        "blocks": [
          {
            "type": "statement",
            "text": "I acknowledge that I have been provided with the Platform Privacy Notice explaining how {council} processes my personal data, including purposes, lawful bases, recipients, retention, international transfers and my rights."
          }
        ]
      },
      {
        "title": "Optional marketing consent — only if used",
        "blocks": [
          {
            "type": "statement",
            "text": "I agree to receive optional programme news, events and updates by {marketingChannels}. I can withdraw this consent at any time."
          }
        ],
        "requires": "marketingChannels"
      },
      {
        "title": "Other optional processing — only if applicable",
        "blocks": [
          {
            "type": "statement",
            "text": "I consent to {optionalPurpose}, as explained in the separate notice. This is optional and is not required to use core mentorship features."
          },
          {
            "type": "paragraph",
            "text": "Do not use one generic checkbox for AI matching, call recording, marketing, sensitive data, public testimonials or unrelated analytics. Explain each optional purpose separately and obtain consent where consent is the appropriate lawful basis."
          }
        ],
        "requires": "optionalPurpose"
      },
      {
        "title": "Mentor declaration",
        "blocks": [
          {
            "type": "statement",
            "text": "I confirm that my mentor profile and qualifications are accurate, I will mentor within my competence, I will comply with the Mentor Code, and I understand participation is voluntary and unpaid."
          }
        ]
      },
      {
        "title": "Mentee declaration",
        "blocks": [
          {
            "type": "statement",
            "text": "I understand that mentorship is voluntary guidance and not a guarantee of employment, admission, funding, certification or other outcome; I will comply with the Mentee Code and make my own decisions."
          }
        ]
      },
      {
        "title": "Acceptance records",
        "blocks": [
          {
            "type": "paragraph",
            "text": "Record user ID, date/time, document version, acceptance event, role selected and consent version. Do not collect more technical data than necessary to demonstrate acceptance."
          }
        ]
      }
    ]
  }
];

/** "a, b or c" from the parts that are known. */
function orList(values: string[]): string {
  const known = values.filter(Boolean);
  if (known.length <= 1) return known[0] ?? "";
  return `${known.slice(0, -1).join(", ")} or ${known[known.length - 1]}`;
}

function tokens(details: PolicyDetails): Record<string, string> {
  const official = details.officialEmail;
  const privacy = details.privacyEmail || official;
  return {
    council: details.council,
    requestChannel: official,
    reportChannels: orList([official, details.phone]),
    stateLaw: details.state ? ` and, where applicable, the laws of ${details.state}` : "",
    contact: [official, details.officeAddress, details.phone].filter(Boolean).join(", "),
    privacyEmail: privacy,
    privacyContact: [details.dataProtectionOfficer, privacy, details.officeAddress, details.phone].filter(Boolean).join(", "),
    reportingChannel: details.safeguardingEmail || official,
    safeguardingChannels: orList([details.safeguardingEmail || official, details.phone, details.officeAddress]),
    complaintsChannel: details.complaintsEmail || official,
    marketingChannels: details.marketingChannels,
    optionalPurpose: details.optionalPurpose,
  };
}

function fill(text: string, values: Record<string, string>): string {
  return text.replace(/\{(\w+)\}/g, (match, key: string) => (key in values ? values[key] : match));
}

function fillBlock(block: PolicyBlock, values: Record<string, string>): PolicyBlock {
  return block.type === "bullets" || block.type === "numbered"
    ? { ...block, items: block.items.map((item) => fill(item, values)) }
    : { ...block, text: fill(block.text, values) };
}

/** The policy with its blanks filled in. Sections that need a detail that is not set are left out. */
export function policyParts(details: PolicyDetails = POLICY_DETAILS): PolicyPart[] {
  const values = tokens(details);
  return PARTS.map((part) => ({
    ...part,
    intro: part.intro?.map((block) => fillBlock(block, values)),
    sections: part.sections
      .filter((section) => !section.requires || !!details[section.requires])
      .map((section) => ({ ...section, blocks: section.blocks.map((block) => fillBlock(block, values)) })),
  }));
}

export function policyPart(id: string, details: PolicyDetails = POLICY_DETAILS): PolicyPart | undefined {
  return policyParts(details).find((part) => part.id === id);
}

/** "Version 1.0", with the effective date once it is set. */
export function versionLine(details: PolicyDetails = POLICY_DETAILS): string {
  return details.effectiveDate ? `Version ${POLICY_VERSION} | Effective date ${details.effectiveDate}` : `Version ${POLICY_VERSION}`;
}

/** The two statements accepted at sign-up (Schedule IX), word for word. */
export function signUpStatements(details: PolicyDetails = POLICY_DETAILS): { terms: string; privacy: string } {
  const consent = policyPart("consent", details);
  const statement = (title: string) => {
    const block = consent?.sections.find((section) => section.title === title)?.blocks.find((item) => item.type === "statement");
    if (!block || block.type !== "statement") throw new Error(`Missing sign-up statement: ${title}`);
    return block.text;
  };
  return { terms: statement("Required age and terms acknowledgement"), privacy: statement("Privacy notice acknowledgement") };
}
