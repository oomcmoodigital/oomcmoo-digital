export interface ReportReasonOption {
  value:
    | 'illegal_item'
    | 'counterfeit_stolen'
    | 'scam_fraud'
    | 'exploitative_content'
    | 'ip_dmca'
    | 'other';
  label: string;
  description: string;
}

export const REPORT_REASONS: ReportReasonOption[] = [
  {
    value: 'illegal_item',
    label: 'Illegal or Prohibited Item',
    description: 'Controlled substances, illegal weapons, explosives, or banned services.',
  },
  {
    value: 'counterfeit_stolen',
    label: 'Counterfeit or Stolen Goods',
    description: 'Knockoffs, stolen property, or unauthorized resale of restricted goods.',
  },
  {
    value: 'scam_fraud',
    label: 'Scam, Fraud, or Malware',
    description: 'Phishing links, fake listings, stolen accounts, or malicious files.',
  },
  {
    value: 'exploitative_content',
    label: 'Exploitative or Harmful Content',
    description: 'Abusive, dangerous, violent, or non-consensual content.',
  },
  {
    value: 'ip_dmca',
    label: 'Copyright / IP Violation (DMCA)',
    description: 'Unauthorized use of trademarked or copyrighted material.',
  },
  {
    value: 'other',
    label: 'Other Policy Violation',
    description: 'Any other violation of our Terms & Conditions.',
  },
];

export interface ModerationScreenResult {
  decision: 'allow' | 'flag' | 'block';
  reasons: string[];
  matchedTerms: string[];
}

// High-confidence prohibited item phrases (strict word boundaries to reduce false positives)
const HARD_BLOCK_PATTERNS: { pattern: RegExp; reason: string; label: string }[] = [
  { pattern: /\b(fentanyl|heroin|cocaine|crack cocaine|methamphetamine|crystal meth|mdma|ecstasy|lsd tabs|oxycodone for sale|xanax without prescription|darknet)\b/i, reason: 'Illegal or controlled narcotics are strictly prohibited.', label: 'controlled substance' },
  { pattern: /\b(csam|child porn|child exploitation|minor explicit)\b/i, reason: 'Exploitative content involving minors is strictly prohibited.', label: 'exploitative content' },
  { pattern: /\b(ghost gun|unserialized receiver|auto sear|glock switch|bump stock|silencer kit|suppressor kit|pipe bomb|explosive device|improvised explosive|detonator|c4 explosive)\b/i, reason: 'Illegal firearms modifications, unserialized weapons, and explosives are strictly prohibited.', label: 'illegal weapon/explosive' },
  { pattern: /\b(stolen credit card|fullz|cvv dump|carding dump|hacked account|ransomware|malware builder|keylogger|ddos for hire|botnet access|fake passport|counterfeit id|fake driver'?s? license|counterfeit currency|fake banknotes)\b/i, reason: 'Fraudulent credentials, cybercrime tools, and forged documents are strictly prohibited.', label: 'fraud/cybercrime item' },
  { pattern: /\b(hitman|murder for hire|human trafficking|illegal ivory|endangered animal parts)\b/i, reason: 'Illegal services and trafficking are strictly prohibited.', label: 'illegal service' },
];

// Sensitive terms requiring seller confirmation / clarification before publishing
const REVIEW_FLAG_PATTERNS: { pattern: RegExp; reason: string; label: string }[] = [
  { pattern: /\b(prescription drugs?|steroids?|opioids?|ketamine|psilocybin|shrooms?|adderall|percocet|viagra without)\b/i, reason: 'Regulated pharmaceuticals and controlled substances cannot be sold on this Marketplace.', label: 'regulated substance' },
  { pattern: /\b(firearm|handgun|rifle|pistol|shotgun|ammunition|ammo box|taser|brass knuckles|switchblade)\b/i, reason: 'Firearms, ammunition, and restricted weapons cannot be sold here. If this is a harmless prop or toy, clearly state that in the title.', label: 'restricted weapon' },
  { pattern: /\b(replica designer|1:1 replica|aaa replica|mirror quality|stolen phone|bypass icloud|imei unlock service)\b/i, reason: 'Counterfeit replicas and stolen-device bypass services are prohibited.', label: 'counterfeit/stolen risk' },
  { pattern: /\b(passport|social security number|ssn list|bank login|crypto drainer|seed phrase list)\b/i, reason: 'Identity documents, account logins, and wallet-draining tools are prohibited.', label: 'sensitive identity/security risk' },
];

export function screenListingContent(
  name: string,
  description: string,
  mediaUrl: string
): ModerationScreenResult {
  const combined = `${name} ${description} ${mediaUrl}`.trim();
  const blockReasons: string[] = [];
  const blockTerms: string[] = [];

  for (const rule of HARD_BLOCK_PATTERNS) {
    if (rule.pattern.test(combined)) {
      if (!blockReasons.includes(rule.reason)) blockReasons.push(rule.reason);
      blockTerms.push(rule.label);
    }
  }

  if (blockReasons.length > 0) {
    return {
      decision: 'block',
      reasons: blockReasons,
      matchedTerms: blockTerms,
    };
  }

  const flagReasons: string[] = [];
  const flagTerms: string[] = [];
  for (const rule of REVIEW_FLAG_PATTERNS) {
    if (rule.pattern.test(combined)) {
      if (!flagReasons.includes(rule.reason)) flagReasons.push(rule.reason);
      flagTerms.push(rule.label);
    }
  }

  if (flagReasons.length > 0) {
    return {
      decision: 'flag',
      reasons: flagReasons,
      matchedTerms: flagTerms,
    };
  }

  return {
    decision: 'allow',
    reasons: [],
    matchedTerms: [],
  };
}
