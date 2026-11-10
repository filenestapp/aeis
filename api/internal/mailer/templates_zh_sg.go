package mailer

const brandName = "狮城升学指南"

type authCopy struct {
	title       string
	intro       string
	buttonLabel string
	notice      string
	footer      string
}

var signInCopy = authCopy{
	title:       "登录你的升学规划账户",
	intro:       "我们收到了一次登录请求。点击下方按钮即可继续你的学校比较、升学规划和学习中心。",
	buttonLabel: "登录账户",
	notice:      "这封邮件将在 15 分钟后失效。如果不是你本人操作，可以忽略这封邮件。",
	footer:      "如需帮助，请从官方网站重新发起登录，不要转发此链接。",
}

var registrationCopy = authCopy{
	title:       "验证邮箱，开始建立家庭规划",
	intro:       "请使用下面的验证码完成邮箱验证，然后设置你的登录密码。",
	buttonLabel: "查看升学规划",
	notice:      "你的验证码是：<strong style=\"font-size:28px;letter-spacing:8px;color:#08634e;\">%s</strong><br><span style=\"color:#68716c;\">验证码 15 分钟内有效。</span>",
	footer:      "如果你没有申请注册，可以忽略这封邮件。",
}
