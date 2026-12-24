import type { Locale } from "./locale";

/**
 * Facts about the operator that the code cannot know. They stay empty until the
 * site owner confirms them, and the legal pages cannot be published while any
 * of them is empty (see legal-policy.ts).
 */
export const legalFactKeys = [
  "operator",
  "contactEmail",
  "dataProtectionContact",
  "hosting",
  "modelProviders",
  "accountRetention",
  "logRetention",
  "backupRetention",
  "governingLaw",
] as const;

export type LegalFactKey = (typeof legalFactKeys)[number];
export type LegalFacts = Record<LegalFactKey, Record<Locale, string>>;

const unconfirmed = () => ({ "zh-SG": "", "en-SG": "" });

export const legalFacts: LegalFacts = {
  operator: unconfirmed(),
  contactEmail: unconfirmed(),
  dataProtectionContact: unconfirmed(),
  hosting: unconfirmed(),
  modelProviders: unconfirmed(),
  accountRetention: unconfirmed(),
  logRetention: unconfirmed(),
  backupRetention: unconfirmed(),
  governingLaw: unconfirmed(),
};

/** What each fact must say, shown in place of an empty one in the draft. */
export const legalFactLabels: LegalFacts = {
  operator: { "zh-SG": "经营主体的法定名称与注册号（UEN）", "en-SG": "operator's legal name and registration number (UEN)" },
  contactEmail: { "zh-SG": "联系邮箱", "en-SG": "contact email" },
  dataProtectionContact: { "zh-SG": "资料保护负责人（DPO）的联系方式", "en-SG": "data protection officer (DPO) contact" },
  hosting: { "zh-SG": "服务器与数据库的托管商和所在地区，以及网络代理服务商", "en-SG": "hosting provider and region for the servers and databases, and the network proxy provider" },
  modelProviders: { "zh-SG": "批改、问答和向量模型的供应商、处理地区，以及是否保留或用于训练", "en-SG": "providers of the grading, answer and embedding models, where they process data, and whether they keep it or train on it" },
  accountRetention: { "zh-SG": "账号与家庭资料的保留期限", "en-SG": "how long account and family data is kept" },
  logRetention: { "zh-SG": "操作记录与服务器日志的保留期限", "en-SG": "how long audit records and server logs are kept" },
  backupRetention: { "zh-SG": "备份的保留期限", "en-SG": "how long backups are kept" },
  governingLaw: { "zh-SG": "适用法律与争议管辖地", "en-SG": "governing law and place of jurisdiction" },
};
