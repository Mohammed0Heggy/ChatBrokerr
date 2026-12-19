export const setCookie = (name, value, timeToLiveMS) => {
  const expires = new Date(new Date().getTime() + timeToLiveMS).toUTCString();
  document.cookie = `${`${name}=${encodeURIComponent(
    value
  )}`}; expires=${expires}; path=/`;
};

export const deleteCookie = (name) => {
  setCookie(name, null, 0);
};

export const getCookie = (name) => {
  const targettedCookie = decodeURIComponent(document.cookie)
    .split(";")
    .find((cookie) => cookie.trim().split("=")[0] === name);
  return targettedCookie?.trim().split("=")[1];
};

// The picture limits, in one place. The same numbers are enforced again in
// Supabase: the bucket's size limit and the product_images trigger in
// supabase/privacy-limits-and-llm.sql. So the form and the server agree and a
// request that skips the form is still refused.
//
// There are no paid plans yet (free 3 / Plus 10 / Pro 20 was the plan), so one
// cap covers every listing today. Lower MAX_IMAGES to 3 here, in
// supabase/privacy-limits-and-llm.sql, when the tiers arrive and read the
// person's plan.
export const MAX_IMAGES = 6;
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // one listing photo
export const MAX_AVATAR_BYTES = 2 * 1024 * 1024; // one profile picture
export const MAX_CHAT_MEDIA_BYTES = 10 * 1024 * 1024; // a chat photo or voice note

// `t` is the translator from useI18n; without it the Arabic message is
// returned, so an existing caller keeps working.
export const validateImages = (images, t = (key) => key) => {
  const availableExtensions = ["png", "jpg", "jpeg", "bmp"];
  const violatedImage = images.find(
    (img) => !availableExtensions.includes(img.file.type.split("/")[1])
  );
  // A phone camera shot is a few megabytes; anything far past that is either a
  // mistake or someone trying to fill the bucket.
  const heavyImage = images.find(
    (img) => Number(img.file.size) > MAX_IMAGE_BYTES
  );

  if (!images.length) return t("برجاء أرفق صور المنتج.");
  else if (violatedImage)
    return t("يجب أن تكون الصورة بإحدى الصيغ ({formats}).", {
      formats: availableExtensions.join(", "),
    });
  else if (heavyImage) return t("الصورة كبيرة أوي. أقصى حجم للصورة ٥ ميجابايت.");
  else if (images.length > MAX_IMAGES)
    return t("أقصى عدد صور للإعلان {count} صور.", { count: MAX_IMAGES });
  return null;
};

export const contacts = [
  {
    id: 0,
    image: require("../assets/person.jpeg"),
    name: "عمرو نسيم",
    date: "9:21م",
    messages: [
      {
        text: "كيف يمكنني التواصل معك",
        me: false,
      },
      {
        text: "أعجبني هذا المنتج",
        me: false,
      },
      {
        text: "يسرني سماع هذا",
        me: true,
      },
      {
        text: "عن طريق واتساب ولينكد إن",
        me: true,
      },
    ],
  },
  {
    id: 1,
    image: require("../assets/person.jpeg"),
    name: "عمر إيهاب",
    date: "9:21م",
    messages: [
      {
        text: "كيف يمكنني التواصل معك",
        me: false,
      },
      {
        text: "أعجبني هذا المنتج",
        me: false,
      },
      {
        text: "يسرني سماع هذا",
        me: true,
      },
      {
        text: "عن طريق واتساب ولينكد إن",
        me: true,
      },
      {
        text: "كيف يمكنني التواصل معك",
        me: false,
      },
      {
        text: "أعجبني هذا المنتج",
        me: false,
      },
      {
        text: "يسرني سماع هذا",
        me: true,
      },
      {
        text: "عن طريق واتساب ولينكد إن",
        me: true,
      },
      {
        text: "كيف يمكنني التواصل معك",
        me: false,
      },
      {
        text: "أعجبني هذا المنتج",
        me: false,
      },
      {
        text: "يسرني سماع هذا",
        me: true,
      },
      {
        text: "عن طريق واتساب ولينكد إن",
        me: true,
      },
      {
        text: "كيف يمكنني التواصل معك",
        me: false,
      },
      {
        text: "أعجبني هذا المنتج",
        me: false,
      },
      {
        text: "يسرني سماع هذا",
        me: true,
      },
      {
        text: "عن طريق واتساب ولينكد إن",
        me: true,
      },
    ],
  },
  {
    id: 2,
    image: require("../assets/person.jpeg"),
    name: "محمد حجي",
    date: "9:21م",
    messages: [
      {
        text: "كيف يمكنني التواصل معك",
        me: false,
      },
      {
        text: "أعجبني هذا المنتج",
        me: false,
      },
      {
        text: "يسرني سماع هذا",
        me: true,
      },
      {
        text: "عن طريق واتساب ولينكد إن",
        me: true,
      },
    ],
  },
  {
    id: 3,
    image: require("../assets/person.jpeg"),
    name: "مصطفى الشهاوي",
    date: "9:21م",
    messages: [
      {
        text: "كيف يمكنني التواصل معك",
        me: false,
      },
      {
        text: "أعجبني هذا المنتج",
        me: false,
      },
      {
        text: "يسرني سماع هذا",
        me: true,
      },
      {
        text: "عن طريق واتساب ولينكد إن",
        me: true,
      },
    ],
  },
  {
    id: 4,
    image: require("../assets/person.jpeg"),
    name: "محمد عبده",
    date: "9:21م",
    messages: [
      {
        text: "كيف يمكنني التواصل معك",
        me: false,
      },
      {
        text: "أعجبني هذا المنتج",
        me: false,
      },
      {
        text: "يسرني سماع هذا",
        me: true,
      },
      {
        text: "عن طريق واتساب ولينكد إن",
        me: true,
      },
    ],
  },
  {
    id: 5,
    image: require("../assets/person.jpeg"),
    name: "محمود الشبرواي",
    date: "9:21م",
    messages: [
      {
        text: "كيف يمكنني التواصل معك",
        me: false,
      },
      {
        text: "أعجبني هذا المنتج",
        me: false,
      },
      {
        text: "يسرني سماع هذا",
        me: true,
      },
      {
        text: "عن طريق واتساب ولينكد إن",
        me: true,
      },
    ],
  },
  {
    id: 6,
    image: require("../assets/person.jpeg"),
    name: "محمد جمال",
    date: "9:21م",
    messages: [
      {
        text: "كيف يمكنني التواصل معك",
        me: false,
      },
      {
        text: "أعجبني هذا المنتج",
        me: false,
      },
      {
        text: "يسرني سماع هذا",
        me: true,
      },
      {
        text: "عن طريق واتساب ولينكد إن",
        me: true,
      },
    ],
  },
  {
    id: 7,
    image: require("../assets/person.jpeg"),
    name: "محمد عدنان",
    date: "9:21م",
    messages: [
      {
        text: "كيف يمكنني التواصل معك",
        me: false,
      },
      {
        text: "أعجبني هذا المنتج",
        me: false,
      },
      {
        text: "يسرني سماع هذا",
        me: true,
      },
      {
        text: "عن طريق واتساب ولينكد إن",
        me: true,
      },
    ],
  },
  {
    id: 8,
    image: require("../assets/person.jpeg"),
    name: "ندى",
    date: "9:21م",
    messages: [
      {
        text: "كيف يمكنني التواصل معك",
        me: false,
      },
      {
        text: "أعجبني هذا المنتج",
        me: false,
      },
      {
        text: "يسرني سماع هذا",
        me: true,
      },
      {
        text: "عن طريق واتساب ولينكد إن",
        me: true,
      },
    ],
  },
  {
    id: 9,
    image: require("../assets/person.jpeg"),
    name: "منة بوريك",
    date: "9:21م",
    messages: [
      {
        text: "كيف يمكنني التواصل معك",
        me: false,
      },
      {
        text: "أعجبني هذا المنتج",
        me: false,
      },
      {
        text: "يسرني سماع هذا",
        me: true,
      },
      {
        text: "عن طريق واتساب ولينكد إن",
        me: true,
      },
    ],
  },
];
