export const LIMITS = {
  name: 100,
  affiliation: 200,
  email: 254,
  message: 4000,
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function trimField(value) {
  return typeof value === "string" ? value.trim() : "";
}

export function validateContact(fields) {
  const errors = {};
  const name = trimField(fields.name);
  const affiliation = trimField(fields.affiliation);
  const email = trimField(fields.email);
  const message = trimField(fields.message);

  if (!name) errors.name = "お名前を入力してください。";
  else if (name.length > LIMITS.name) errors.name = `お名前は${LIMITS.name}文字以内で入力してください。`;

  if (affiliation.length > LIMITS.affiliation) {
    errors.affiliation = `ご所属は${LIMITS.affiliation}文字以内で入力してください。`;
  }

  if (!email) errors.email = "メールアドレスを入力してください。";
  else if (email.length > LIMITS.email) errors.email = `メールアドレスは${LIMITS.email}文字以内で入力してください。`;
  else if (!EMAIL_RE.test(email)) errors.email = "メールアドレスの形式で入力してください（例：name@example.com）。";

  if (!message) errors.message = "内容を入力してください。";
  else if (message.length > LIMITS.message) errors.message = `内容は${LIMITS.message}文字以内で入力してください。`;

  return {
    ok: Object.keys(errors).length === 0,
    errors,
    values: { name, affiliation, email, message },
  };
}
