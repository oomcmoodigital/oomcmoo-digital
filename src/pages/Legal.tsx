import { type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ShieldAlert, FileText, Lock, Mail, ArrowLeft } from 'lucide-react';

const LAST_UPDATED = 'December 19, 2026';
const ABUSE_EMAIL = 'oomcmoo@gmail.com';
const PLATFORM_NAME = 'oOMCMOo Digital';

function LegalLayout({
  icon,
  title,
  subtitle,
  children,
}: {
  icon: ReactNode;
  title: string;
  subtitle: string;
  children: ReactNode;
}) {
  return (
    <div className="max-w-4xl mx-auto p-6 md:p-10 space-y-8 pb-24">
      <div className="space-y-4">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-indigo-600 hover:text-indigo-800"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to Home
        </Link>

        <div className="flex items-start gap-3">
          <div className="p-3 bg-indigo-50 text-indigo-600 rounded-2xl shrink-0">{icon}</div>
          <div className="space-y-1">
            <h1 className="baseball-title text-4xl md:text-5xl">{title}</h1>
            <p className="text-sm text-gray-500">{subtitle}</p>
            <p className="text-[11px] font-bold uppercase tracking-wider text-gray-400">
              Last updated: {LAST_UPDATED}
            </p>
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-900 leading-relaxed">
          <strong>Template Notice:</strong> These policy documents are provided as a practical launch baseline for{' '}
          {PLATFORM_NAME} and do not constitute formal legal advice. Have a qualified attorney review and customize
          them for your operating jurisdiction before commercial launch.
        </div>
      </div>

      <article className="bg-white rounded-[32px] border border-gray-100 shadow-sm p-6 md:p-10 space-y-8 text-sm text-gray-700 leading-relaxed">
        {children}

        <section className="pt-6 border-t border-gray-100 space-y-2">
          <h2 className="text-base font-black text-gray-900 flex items-center gap-2">
            <Mail className="w-4 h-4 text-indigo-600" />
            Abuse, DMCA & Legal Contact
          </h2>
          <p>
            To report illegal items, copyright infringement (DMCA notices), privacy requests, or safety concerns,
            email{' '}
            <a href={`mailto:${ABUSE_EMAIL}`} className="font-bold text-indigo-600 hover:underline">
              {ABUSE_EMAIL}
            </a>
            , or use the in-app <strong>Report</strong> button on any Marketplace listing.
          </p>
        </section>
      </article>

      <div className="flex flex-wrap justify-center gap-4 text-xs font-bold text-gray-500">
        <Link to="/terms" className="hover:text-indigo-600">
          Terms & Conditions
        </Link>
        <span>•</span>
        <Link to="/privacy" className="hover:text-indigo-600">
          Privacy Policy
        </Link>
        <span>•</span>
        <Link to="/prohibited-items" className="hover:text-indigo-600">
          Prohibited Items Policy
        </Link>
      </div>
    </div>
  );
}

function PolicySection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-2.5">
      <h2 className="text-lg font-black text-gray-900">{title}</h2>
      <div className="space-y-2">{children}</div>
    </section>
  );
}

export function TermsPage() {
  return (
    <LegalLayout
      icon={<FileText className="w-6 h-6" />}
      title="Terms & Conditions"
      subtitle={`Rules governing accounts, social content, group chats, and Marketplace listings on ${PLATFORM_NAME}.`}
    >
      <PolicySection title="1. Acceptance & Eligibility">
        <p>
          By signing in, browsing, messaging, or posting on {PLATFORM_NAME}, you agree to these Terms & Conditions,
          our{' '}
          <Link to="/privacy" className="text-indigo-600 font-semibold hover:underline">
            Privacy Policy
          </Link>
          , and our{' '}
          <Link to="/prohibited-items" className="text-indigo-600 font-semibold hover:underline">
            Prohibited Items Policy
          </Link>
          . You must be at least 13 years old (or the minimum age required in your jurisdiction) to use the platform,
          and at least 18 years old to enter into commercial transactions on the Marketplace.
        </p>
      </PolicySection>

      <PolicySection title="2. Neutral Marketplace Host Role">
        <p>
          {PLATFORM_NAME} is a social platform and community Marketplace connecting independent users. We do not
          manufacture, inspect, take custody of, or guarantee items listed by members, and we do not hold buyer or
          seller funds directly. Users are solely responsible for the legality, accuracy, safety, and fulfillment of
          their listings and transactions.
        </p>
      </PolicySection>

      <PolicySection title="3. Accounts, Security & Suspension">
        <p>
          Accounts require a verified email address via Google Sign-In. You are responsible for activity under your
          account. We reserve the right to screen content, remove listings, revoke group invite links, and suspend or
          terminate accounts that violate these Terms, post prohibited items, evade security controls, or expose the
          community to legal or safety risk.
        </p>
      </PolicySection>

      <PolicySection title="4. Prohibited Items & Mandatory Cooperation">
        <p>
          Listing, promoting, trading, or linking to illegal goods, controlled substances, illegal weapons, stolen or
          counterfeit items, fraudulent tools, or exploitative content is strictly prohibited. We cooperate with valid
          legal process and mandatory reporting obligations (such as law-enforcement requests or NCMEC reports where
          required by law).
        </p>
      </PolicySection>

      <PolicySection title="5. Content Ownership & Optional Wallet Signing">
        <p>
          You retain ownership of content you create and post. Optionally, you may attach a cryptographic SHA-256
          content hash and a message signature from a supported Web3 wallet (such as Freighter, MetaMask, Phantom,
          Trust Wallet, or Coinbase Wallet). {PLATFORM_NAME} never requests, stores, or transmits your private keys
          or recovery seed phrases. Wallet-signed proofs are client-side timestamped attestations and are not formal
          government copyright registrations or on-chain legal judgments.
        </p>
      </PolicySection>

      <PolicySection title="6. External Links & Third-Party Storage (MEGA Cloud)">
        <p>
          Members may link external HTTPS media or third-party cloud storage such as MEGA (mega.nz). {PLATFORM_NAME}
          is not affiliated with MEGA, does not automatically provision accounts or enforce encryption on third-party
          sites, and is not responsible for the availability, legality, or privacy practices of external websites.
        </p>
      </PolicySection>

      <PolicySection title="7. Notice-and-Takedown (DMCA & Illegal Content)">
        <p>
          If you believe a listing or post infringes your copyright/trademark or violates the law, submit a report via
          the in-app <strong>Report</strong> button or email{' '}
          <a href={`mailto:${ABUSE_EMAIL}`} className="font-semibold text-indigo-600 hover:underline">
            {ABUSE_EMAIL}
          </a>{' '}
          with the listing title/URL, explanation of the violation, and proof of ownership or authority. Valid notices
          are reviewed and acted on promptly, and repeat infringers are subject to permanent suspension.
        </p>
      </PolicySection>

      <PolicySection title="8. Disclaimers & Limitation of Liability">
        <p>
          To the maximum extent permitted by law, {PLATFORM_NAME} is provided &ldquo;as is&rdquo; without warranties
          of any kind. {PLATFORM_NAME} is not liable for indirect, incidental, or consequential damages arising from
          user-to-user transactions, third-party links, or temporary service interruptions.
        </p>
      </PolicySection>
    </LegalLayout>
  );
}

export function PrivacyPage() {
  return (
    <LegalLayout
      icon={<Lock className="w-6 h-6" />}
      title="Privacy Policy"
      subtitle={`How ${PLATFORM_NAME} collects, isolates, protects, and deletes personal data.`}
    >
      <PolicySection title="1. Private vs. Public Data Separation">
        <p>
          We use a split-collection privacy architecture in Google Cloud Firestore:
        </p>
        <ul className="list-disc pl-5 space-y-1.5">
          <li>
            <strong>Private Account Record:</strong> Your email address, role, optional age, optional gender, and
            account moderation status are stored in a private record readable only by you and authorized
            administrators.
          </li>
          <li>
            <strong>Public Profile Card:</strong> Your display name, avatar, bio, location, interests, optional
            public wallet address, and optional MEGA folder link are shared publicly for chat discovery and profile
            viewing—never your email address or private fields.
          </li>
        </ul>
      </PolicySection>

      <PolicySection title="2. Data You Create & Upload">
        <p>
          We store the Marketplace listings, profile posts (pictures, stories, text stories, videos), chat messages,
          group invite links, and any abuse/moderation reports you submit. Images uploaded directly are compressed in
          your browser and validated as safe raster images (JPG, PNG, or WebP) before saving. External media links
          must use HTTPS.
        </p>
      </PolicySection>

      <PolicySection title="3. Web3 Wallets & Cryptographic Proofs">
        <p>
          Connecting a wallet shares only your public wallet address, network type, provider name, and any message
          signature you explicitly approve to prove content authorship. We never request or access private keys, seed
          phrases, or custody of funds.
        </p>
      </PolicySection>

      <PolicySection title="4. AI Assistant & Server-Side Proxies">
        <p>
          When you voluntarily use the AI chat assistant or AI product-image generator, your prompt (and up to the
          last 15 chat messages for context) is sent through our authenticated server-side proxy so API keys remain
          strictly confidential. Do not submit passwords, sensitive government IDs, or private keys in AI prompts.
        </p>
      </PolicySection>

      <PolicySection title="5. Security Audit Logs & Abuse Prevention">
        <p>
          To protect the platform from unauthorized access, spam, CSRF attacks, and illegal content, our server
          records security events (timestamp, event type, request path, IP address, optional Cloudflare trace headers,
          and authenticated user ID). Access to security logs and moderation reports is restricted strictly to
          verified platform administrators.
        </p>
      </PolicySection>

      <PolicySection title="6. Third-Party Services">
        <p>
          {PLATFORM_NAME} relies on Google Firebase (Authentication and Cloud Firestore) for identity and data
          storage. If you choose to click or link external services such as MEGA Cloud, YouTube, or Vimeo, those
          providers govern their own data collection under their respective privacy policies.
        </p>
      </PolicySection>

      <PolicySection title="7. Your Rights & Data Deletion">
        <p>
          You can edit or delete your own Marketplace listings and profile posts directly inside the app at any time.
          To request full account deletion or export of your personal account record, email{' '}
          <a href={`mailto:${ABUSE_EMAIL}`} className="font-semibold text-indigo-600 hover:underline">
            {ABUSE_EMAIL}
          </a>{' '}
          from your verified account email.
        </p>
      </PolicySection>
    </LegalLayout>
  );
}

export function ProhibitedItemsPage() {
  return (
    <LegalLayout
      icon={<ShieldAlert className="w-6 h-6" />}
      title="Prohibited Items & Acceptable Use"
      subtitle="Zero tolerance for illegal goods, scams, and harmful content."
    >
      <PolicySection title="Our Commitment to Safety">
        <p>
          {PLATFORM_NAME} strictly prohibits illegal trade and actively screens Marketplace listings before
          publication. Automated checks are combined with user reporting and administrator takedowns to keep the
          community safe and lawful.
        </p>
      </PolicySection>

      <PolicySection title="Strictly Prohibited Categories">
        <ul className="list-disc pl-5 space-y-2">
          <li>
            <strong>Illegal Drugs & Controlled Substances:</strong> Narcotics, unprescribed pharmaceuticals,
            synthetic drugs, drug paraphernalia designed for illegal substances, and darknet market links.
          </li>
          <li>
            <strong>Weapons & Explosives:</strong> Firearms, ammunition, unserialized (&ldquo;ghost&rdquo;) gun
            parts, automatic conversion devices, silencers/suppressors, explosives, and hazardous materials.
          </li>
          <li>
            <strong>Exploitation & Harm:</strong> Any exploitative content involving minors (strict zero tolerance
            and mandatory reporting to NCMEC/law enforcement), non-consensual intimate imagery, violence, or
            harassment.
          </li>
          <li>
            <strong>Stolen, Counterfeit & Infringing Goods:</strong> Stolen property, bypassed/locked devices,
            counterfeit replicas, forged IDs/passports, counterfeit currency, and pirated or IP-infringing goods.
          </li>
          <li>
            <strong>Fraud, Malware & Cybercrime:</strong> Phishing links, stolen logins/credit cards, malware,
            ransomware, wallet drainers, DDoS services, Ponzi/pyramid schemes, and deceptive scams.
          </li>
          <li>
            <strong>Endangered Wildlife & Illegal Services:</strong> Trafficking, endangered animal parts, or any
            good/service illegal to buy, sell, or advertise under applicable local, national, or international law.
          </li>
        </ul>
      </PolicySection>

      <PolicySection title="How Enforcement Works">
        <ul className="list-disc pl-5 space-y-1.5">
          <li>
            <strong>Pre-Publish Screening:</strong> New and edited listings are automatically checked against
            prohibited-item rules before reaching the public Marketplace.
          </li>
          <li>
            <strong>Community Reporting:</strong> Any verified user can click the <strong>Report</strong> button on a
            listing to send it directly to the administrator moderation queue.
          </li>
          <li>
            <strong>Takedowns & Suspension:</strong> Confirmed violations result in immediate listing removal,
            documented moderation review, and account suspension for severe or repeat offenses.
          </li>
          <li>
            <strong>Seller Attestation:</strong> Every new listing records a server-side timestamp confirming the
            seller agreed to these policies and warranted that the item is lawful to sell.
          </li>
        </ul>
      </PolicySection>
    </LegalLayout>
  );
}
