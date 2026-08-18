export type SubscriptionState = "none" | "trialing" | "active" | "pending" | "failed" | "expired";

export type SubscriptionEntitlement = {
  key: string;
  label: string;
  description: string;
  access: "included" | "preview" | "coming_soon";
};

export type FamilySubscriptionSnapshot = {
  state: SubscriptionState;
  planCode: string;
  planName: string;
  renewsAt?: string;
  entitlements: SubscriptionEntitlement[];
};

export const defaultFamilySubscription: FamilySubscriptionSnapshot = {
  state: "none",
  planCode: "free-research",
  planName: "公开研究",
  entitlements: [
    {
      key: "public_school_research",
      label: "学校搜索、详情与基础对比",
      description: "学校资料、公开录取参考、P1 与升学路径信息。",
      access: "included",
    },
    {
      key: "public_education_guides",
      label: "公开知识库与时间表",
      description: "招生、学术日历、AEIS 与升学指南。",
      access: "included",
    },
    {
      key: "family_planning",
      label: "持续升学规划与瓶颈干预",
      description: "围绕学生档案持续更新目标、风险和下一步行动。",
      access: "preview",
    },
    {
      key: "learning_loop",
      label: "学习中心与 AI 批改闭环",
      description: "诊断、练习、反馈、复习与掌握度追踪。",
      access: "preview",
    },
  ],
};
