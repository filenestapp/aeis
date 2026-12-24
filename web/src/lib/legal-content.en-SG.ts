import type { LegalContent } from "./legal-content";

export const legalContent: LegalContent = {
  version: "Version and effective date",
  contents: "Contents",
  draftTitle: "Draft, not published",
  draftBody: "This page is visible in local preview only. The operator must confirm the marked items, and a lawyer should review the text.",
  unconfirmed: "To confirm",
  accountNotice: { before: "Accounts are opened by a parent or guardian. By creating one you agree to the ", and: " and confirm you have read the ", after: "." },
  profileConsent: { before: "I am this student's parent or legal guardian. I have read the ", and: " and the ", after: ", and I consent to creating a private student profile for education planning and learning services." },
  privacy: {
    title: "Privacy Policy",
    description: "What Singapore Education Navigator collects, how it is used, who processes it, and how to export or delete it.",
    summary: "You can look up schools and guides without signing in. Once you sign in, we keep what you enter about your child to provide education planning and learning services. You can export your family's data, and delete a student profile or the whole family space.",
    sections: [
      { id: "who", title: "Who is responsible for your data", blocks: [
        "This website (bestschool.sg, Singapore Education Navigator) is operated by {{operator}}, which is responsible for the personal data described here.",
        "Data protection officer: {{dataProtectionContact}}. General contact: {{contactEmail}}.",
      ] },
      { id: "children", title: "Children and guardian consent", blocks: [
        "A parent or guardian should open the account. Before creating a student profile, you must confirm that you are the student's parent or legal guardian and consent to our processing the student's data. A child under 13 cannot give this consent; a parent or guardian must.",
        "If a student needs a separate sign-in, the family administrator sends an invitation. We do not verify age at registration. If you learn that a child has registered without a guardian's consent, please contact us.",
        "You may use a nickname for the student. A legal name is not needed.",
      ] },
      { id: "collect", title: "What we collect", blocks: [
        "This is the data the website stores:",
        [
          "Account: email, a hash of your password if you set one, language, time zone and last sign-in time.",
          "Google sign-in, if used: Google account identifier, email and its verification status, name and profile picture address.",
          "Sign-in security: session records, with hashes of your browser identifier and IP address. Sessions expire after 30 days and sign-in requests after 15 minutes.",
          "Student profile: display name, education stage, status (citizen, PR or international), gender, postal code, home address, current school, target school, estimated PSLE score and subject ALs, weekly study time, planning preferences, and the history of changes to these. Most fields can be left blank.",
          "Planning and learning: goals, plans, tasks, practice answers, grading results, mastery, mistakes, reviews and appeals, saved school comparisons and followed schools.",
          "Worksheet photos, if uploaded: the image and its grading result.",
          "Family members: the email, role and permissions of people you invite.",
          "Consent and notifications: the policy version you agreed to and when, notification settings and email delivery records.",
          "Audit records: important actions on family data, such as exports and deletions.",
        ],
        "When you look for nearby schools, we receive your location only if you allow it in your browser, and use it to calculate distance.",
      ] },
      { id: "use", title: "How we use it", blocks: [
        [
          "To sign you in, protect accounts and prevent abuse.",
          "To build education plans, tasks and study schedules for the student.",
          "To grade practice and show learning progress.",
          "To calculate distance and routes from home to schools.",
          "To send sign-in emails, invitations and the reminders you turn on.",
          "To understand how the website is used, once you agree.",
        ],
      ] },
      { id: "share", title: "Who processes it for us", blocks: [
        "These services receive the data needed for the features above:",
        [
          "Hosting and network: {{hosting}}.",
          "AI models: {{modelProviders}}. Grading a worksheet sends the photo, subject, level and language. Grading a written answer sends the student's answer, the marking criteria and the maximum score, without the student's name. Please do not write names or other personal data in photos or answers. The public question tool sends the question you type, which is not stored in our main database.",
          "OneMap (Singapore Land Authority): our server forwards the address or postal code you type, coordinates and route requests. Your browser downloads map images directly from OneMap, so OneMap sees your IP address.",
          "Resend: the recipient's email address and the email content.",
          "Google: only if you choose Google sign-in.",
          "Google Analytics and Microsoft Clarity: only after you agree to analytics.",
        ],
        "These services may process data outside Singapore. Family members can see student data in the same family according to their role, so check before you invite someone.",
      ] },
      { id: "analytics", title: "Cookies and analytics", blocks: [
        "Necessary cookies: a sign-in session cookie (30 days) and, during Google sign-in, two temporary cookies that last up to 10 minutes. Your analytics choice is saved in your browser.",
        "Google Analytics and Microsoft Clarity load only after you choose “Accept”. They use their own cookies and record pages visited and events such as searching for, viewing or comparing a school and choosing to sign in. Clarity also records clicks and scrolling on the page.",
        "Even after you agree, these tools do not load on sign-in, registration, invitation, email verification or profile set-up pages, or on any page while you are signed in. When signed out, you can choose again at any time under “Analytics settings” in the footer of public pages.",
      ] },
      { id: "retention", title: "How long we keep it", blocks: [
        [
          "Account and family data: {{accountRetention}}.",
          "Audit records and server logs: {{logRetention}}.",
          "Backups: {{backupRetention}}.",
        ],
        "Expired sessions and sign-in requests can no longer be used, but their records are not deleted automatically when they expire.",
      ] },
      { id: "rights", title: "Access, export, correction and deletion", blocks: [
        "Correction: you can edit the student profile yourself.",
        "Export: the family administrator can export the family, members, student profiles, consent records, plans, tasks and learning records. The self-service export does not currently include mistake records, worksheet photos, followed schools, account and Google sign-in data, sessions or audit records. Contact us if you need these.",
        "Deletion: the family administrator can delete a student profile or the whole family space. Deleting the family space removes student profiles, goals, plans, consent records, notification settings, memberships, invitations, saved comparisons, and the schools members followed in that family with their reminder records. If you also belong to another family, schools you followed there are kept.",
        "The website does not currently let you delete your sign-in account yourself. Self-service deletion does not remove the sign-in account (email, password hash, Google data), session and sign-in request records, audit records, or some request results held to handle repeated submissions. Contact us to have these deleted.",
        "Withdrawing consent: deleting a student profile stops our further use of it. You can also contact us to withdraw consent, but the related features will then stop working.",
        "Send requests to {{dataProtectionContact}} from your registered email address so that we can verify who you are.",
      ] },
      { id: "security", title: "Security", blocks: [
        "Passwords are stored only as hashes. Scripts on the page cannot read the sign-in cookie, and signing out ends the session at once. Student data is shown only to members of the same family who have permission. No system is completely secure; if you notice anything suspicious, please contact us promptly.",
      ] },
      { id: "changes", title: "Changes to this policy", blocks: [
        "When this policy changes, the version date at the top of the page changes too. We record the version you agreed to when you create a student profile.",
      ] },
    ],
  },
  terms: {
    title: "Terms of Service",
    description: "Conditions for using Singapore Education Navigator, covering accounts, data, AI results and uploads.",
    summary: "This website helps families understand schools and plan ahead. It is not an official government or school service and does not guarantee admission.",
    sections: [
      { id: "about", title: "About this service", blocks: [
        "This website is operated by {{operator}}. By using it you agree to these terms. The Privacy Policy explains how data is handled.",
        "This is not an official website of the Ministry of Education (MOE), the Singapore Examinations and Assessment Board (SEAB) or any school, and it does not represent them.",
      ] },
      { id: "account", title: "Accounts", blocks: [
        [
          "Accounts should be opened by a parent or guardian aged 18 or above.",
          "A child under 13 may use the service only with a parent's or guardian's consent and by invitation from the family administrator.",
          "You may create profiles only for your own children or children in your care, and the information should be accurate.",
          "Keep your sign-in details safe. Contact us if someone else is using your account.",
        ],
      ] },
      { id: "information", title: "School and admission information", blocks: [
        "Vacancies, applicant numbers, cut-off points and other past data are for planning only. They do not predict or guarantee admission. Registration rules, dates and school arrangements can change, so follow what MOE, SEAB and the school announce for the year.",
        "We try to correct mistakes but do not promise that the information is always complete or current.",
      ] },
      { id: "ai", title: "AI-generated content", blocks: [
        "Public answers, written-answer grading and photo grading are produced by AI models and can be wrong. Do not make education decisions on these results alone. If you question a grade, you can ask for a review in the learning centre.",
      ] },
      { id: "content", title: "Content you upload", blocks: [
        "You keep your rights in what you upload, and allow us to store and process it to provide the service. Upload only what you have the right to use, and do not upload other people's personal data.",
      ] },
      { id: "use", title: "Acceptable use", blocks: [
        "Do not:",
        [
          "Access another person's account or data without permission.",
          "Disrupt the website or bypass access limits.",
          "Scrape content in bulk or resell this website's data.",
          "Use the service for anything unlawful.",
        ],
      ] },
      { id: "fees", title: "Fees", blocks: [
        "Public research is free, and the website currently has no paid features. If paid plans are introduced, we will explain pricing, payment and cancellation first, and you decide whether to buy.",
      ] },
      { id: "liability", title: "Service changes and liability", blocks: [
        "We may change, suspend or stop parts of the service. You may stop using it at any time and export or delete your data as the Privacy Policy describes.",
        "To the extent the law allows, we are not liable for loss caused by relying on this website's reference information or AI results. Nothing in these terms excludes or limits liability that the law does not allow us to exclude.",
      ] },
      { id: "law", title: "Governing law and contact", blocks: [
        "Governing law and jurisdiction: {{governingLaw}}.",
        "Questions about these terms: {{contactEmail}}. When the terms change, the version date at the top of the page changes too.",
      ] },
    ],
  },
};
