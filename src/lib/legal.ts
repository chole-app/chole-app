import { type ClubDetails, contactLine, operatorLine } from "./club-details";
import type { Locale } from "./i18n";

// The app's terms of use (/terms) and privacy policy (/privacy). Kept out of the dictionaries, which every page
// loads. Update the privacy policy whenever the app starts to collect, show or share something new.

export const LEGAL_UPDATED = "2027-01-01";

export interface LegalDoc {
  title: string;
  sections: { heading: string; items: string[] }[];
}

export interface LegalOptions {
  club: ClubDetails;
  /** Mention the prizes: only once everyone can see them. */
  prizes: boolean;
}

export const appTerms = (locale: Locale, o: LegalOptions): LegalDoc => (locale === "he" ? termsHe(o) : termsEn(o));
export const privacyPolicy = (locale: Locale, o: LegalOptions): LegalDoc => (locale === "he" ? privacyHe(o) : privacyEn(o));

const termsEn = ({ club, prizes }: LegalOptions): LegalDoc => ({
  title: "Terms of use",
  sections: [
    {
      heading: "The app",
      items: [
        operatorLine("en", "The app is run by", club),
        "CholeX is the club's ladder: players log matches, and the app calculates ratings from them. It's free to use.",
        "Using the app means you accept these terms. How we handle personal details is in the privacy policy.",
      ],
    },
    {
      heading: "Your profile",
      items: [
        "Use your real name, your own email and your own phone number, and keep one profile.",
        "Upload only a photo of yourself that you're allowed to use. By uploading it you let the club show it in the app.",
        "Names and photos must be respectful.",
      ],
    },
    {
      heading: "Matches and ratings",
      items: [
        "Log only real matches, with their real result.",
        "A match counts once the opponent confirms it, or automatically if they don't respond in time. A wrong result can be disputed in the app, and an admin decides.",
        "Ratings are calculated automatically. They can change when a match is corrected or when the club changes the way they're calculated.",
        ...(prizes ? ["The prizes have their own terms, on the Prizes page."] : []),
      ],
    },
    {
      heading: "What the club can do",
      items: [
        "Admins can correct or cancel matches, change a name or photo that breaks these terms, and merge duplicate profiles.",
        "Admins can close the profile of someone who logs false matches, pretends to be someone else or harms other players or the app.",
      ],
    },
    {
      heading: "Good to know",
      items: [
        "We try to keep the app working and correct, but it may have mistakes or be unavailable at times. As far as the law allows, the club isn't responsible for damage caused by this.",
        "You can stop using the app at any time and ask us to close your profile.",
        "The club can change the app and these terms. The current version is always here.",
      ],
    },
    {
      heading: "General",
      items: [
        "Israeli law applies. Nothing here takes away rights you have by law.",
        "If the Hebrew and English versions differ, the Hebrew version applies.",
        `Questions? Ask ${contactLine("en", club)}`,
      ],
    },
  ],
});

const termsHe = ({ club, prizes }: LegalOptions): LegalDoc => ({
  title: "תנאי שימוש",
  sections: [
    {
      heading: "האפליקציה",
      items: [
        operatorLine("he", "האפליקציה מופעלת על ידי", club),
        "CholeX היא טבלת הדירוג של המועדון: השחקנים רושמים משחקים, והאפליקציה מחשבת מהם דירוג. השימוש בחינם.",
        "השימוש באפליקציה הוא הסכמה לתנאים האלה. במדיניות הפרטיות מוסבר מה נעשה עם פרטים אישיים.",
      ],
    },
    {
      heading: "הפרופיל שלך",
      items: [
        "יש להשתמש בשם אמיתי, באימייל ובמספר טלפון אישיים, ולהחזיק פרופיל אחד בלבד.",
        "מותר להעלות רק תמונה שלך שיש לך זכות להשתמש בה. העלאת התמונה מאפשרת למועדון להציג אותה באפליקציה.",
        "שמות ותמונות צריכים להיות מכבדים.",
      ],
    },
    {
      heading: "משחקים ודירוג",
      items: [
        "מותר לרשום רק משחקים אמיתיים, עם התוצאה האמיתית.",
        "משחק נספר אחרי אישור של היריב/ה, או אוטומטית אם לא הגיעה תשובה בזמן. אפשר לערער באפליקציה על תוצאה לא נכונה, ומנהלי האפליקציה מחליטים.",
        "הדירוג מחושב אוטומטית. הוא יכול להשתנות כשמשחק מתוקן או כשהמועדון משנה את שיטת החישוב.",
        ...(prizes ? ["לפרסים יש תקנון נפרד, בעמוד הפרסים."] : []),
      ],
    },
    {
      heading: "מה המועדון יכול לעשות",
      items: [
        "מנהלי האפליקציה יכולים לתקן או לבטל משחקים, לשנות שם או תמונה שלא עומדים בתנאים, ולאחד פרופילים כפולים.",
        "מנהלי האפליקציה יכולים לסגור פרופיל במקרה של רישום משחקים שלא היו, התחזות או פגיעה בשחקנים אחרים או באפליקציה.",
      ],
    },
    {
      heading: "טוב לדעת",
      items: [
        "אנחנו משתדלים שהאפליקציה תעבוד ותהיה מדויקת, אבל ייתכנו טעויות או זמנים שבהם היא לא זמינה. ככל שהחוק מאפשר, המועדון לא אחראי לנזק שנגרם מכך.",
        "אפשר להפסיק להשתמש באפליקציה בכל עת, ולבקש מאיתנו לסגור את הפרופיל.",
        "המועדון יכול לשנות את האפליקציה ואת התנאים. הגרסה העדכנית נמצאת תמיד כאן.",
      ],
    },
    {
      heading: "כללי",
      items: [
        "על התנאים חל הדין הישראלי. אין בהם כדי לגרוע מזכויות שניתנות לפי חוק.",
        "אם יש הבדל בין הגרסה בעברית לגרסה באנגלית, הגרסה בעברית היא הקובעת.",
        `שאלות? ${contactLine("he", club)}`,
      ],
    },
  ],
});

const privacyEn = ({ club, prizes }: LegalOptions): LegalDoc => ({
  title: "Privacy policy",
  sections: [
    {
      heading: "Who we are",
      items: [operatorLine("en", "The app is run by", club), "The club is responsible for the personal details in the app."],
    },
    {
      heading: "What we keep",
      items: [
        "What you give us: your name, email, phone number and, if you want, a photo. If you crop a photo, we also keep the full one, privately, so you can crop it again.",
        "What you do in the app: matches, results and disputes, the players you follow, and your language, text size and notification choices.",
        '"I\'m here": when you tap it, we keep that you\'re at the club. It ends after two hours or when you leave, and the record is deleted within about a day.',
        "Notifications: if you turn them on, the address your browser gives us for sending them to your device.",
        ...(prizes ? ["Prizes: the points you earned and the prizes you redeemed."] : []),
        "Technical details: when you last signed in, and logs with details such as IP addresses that the services running the app keep.",
        "Earlier matches: names, results and some photos from the club's match records before the app. So a player can have a profile without ever signing in.",
      ],
    },
    {
      heading: "What we use it for",
      items: [
        "To run the ladder, sign you in, tell you about your matches and the players you follow, and keep results fair.",
        "We don't sell personal details, show ads or use tracking tools.",
        "You don't have to give us any details by law. Without an email and a phone number you can't open a profile, but you can still view the ladder.",
      ],
    },
    {
      heading: "Who can see it",
      items: [
        "Everyone, also without signing in: names, photos, ratings, matches and statistics.",
        "Players who are signed in: who is at the club now. This comes from \"I'm here\" and from matches logged in the last hour.",
        "An opponent who logged a match against you: a link that opens a WhatsApp chat with your number, while the match waits for your confirmation.",
        `App admins: also email, phone number, the full photo${prizes ? ", sign-in times, prize points and redeemed prizes" : " and sign-in times"}.`,
        "The reason you write for a dispute: the other player in the match and the app admins.",
        "The players you follow aren't told, and the list isn't shown to other players.",
      ],
    },
    {
      heading: "Services we use",
      items: [
        "Supabase keeps the data and handles sign-in (servers in Germany). Vercel runs the site. Resend sends the emails. Apple, Google or Mozilla deliver notifications, depending on your browser.",
        "So details are kept and processed outside Israel. These services get only what they need to do their part.",
        "We may also hand over details if the law requires it.",
      ],
    },
    {
      heading: "Cookies",
      items: [
        "We use only what the app needs: cookies that keep you signed in and remember your language, and small settings saved in your browser.",
      ],
    },
    {
      heading: "Your choices",
      items: [
        "In your profile settings you can change your name, phone number and photo, and turn notifications and emails off.",
        "You can ask to see the details we keep about you, to correct them or to delete them, also if you never signed in. We'll answer within 30 days.",
        "When we delete a profile, we delete the email, phone number and photo and remove the name. The match results stay without the name, because other players' ratings depend on them.",
        "We keep details for as long as the profile exists.",
        `To ask: ${contactLine("en", club)}`,
        "You can also complain to the Privacy Protection Authority in Israel.",
      ],
    },
    {
      heading: "Changes",
      items: [
        "If we change this policy, the current version will be here. We'll announce an important change in the app.",
        "If the Hebrew and English versions differ, the Hebrew version applies.",
      ],
    },
  ],
});

const privacyHe = ({ club, prizes }: LegalOptions): LegalDoc => ({
  title: "מדיניות פרטיות",
  sections: [
    {
      heading: "מי אנחנו",
      items: [operatorLine("he", "האפליקציה מופעלת על ידי", club), "המועדון אחראי לפרטים האישיים שבאפליקציה."],
    },
    {
      heading: "מה אנחנו שומרים",
      items: [
        "מה שמסרת לנו: שם, אימייל, מספר טלפון, ואם רוצים גם תמונה. אם חתכת תמונה, אנחנו שומרים גם את התמונה המלאה, באופן פרטי, כדי שאפשר יהיה לחתוך אותה שוב.",
        "מה שעושים באפליקציה: משחקים, תוצאות וערעורים, השחקנים שבחרת לעקוב אחריהם, ובחירות של שפה, גודל טקסט והתראות.",
        "\"אני כאן\": לחיצה על הכפתור שומרת שהגעת למועדון. זה מסתיים אחרי שעתיים או כשמסמנים יציאה, והרישום נמחק תוך יום בערך.",
        "התראות: אם הפעלת אותן, הכתובת שהדפדפן נותן לנו כדי לשלוח אותן למכשיר שלך.",
        ...(prizes ? ["פרסים: הנקודות שצברת והפרסים שמימשת."] : []),
        "פרטים טכניים: מתי נכנסת לאחרונה, ורישומים עם פרטים כמו כתובת IP שנשמרים בשירותים שמפעילים את האפליקציה.",
        "משחקים קודמים: שמות, תוצאות וחלק מהתמונות מרישומי המשחקים של המועדון מלפני האפליקציה. לכן יכול להיות פרופיל גם למי שאף פעם לא נכנסו לאפליקציה.",
      ],
    },
    {
      heading: "למה אנחנו משתמשים בזה",
      items: [
        "כדי להפעיל את הדירוג, לאפשר כניסה, לעדכן על המשחקים שלך ועל השחקנים שבחרת לעקוב אחריהם, ולשמור על תוצאות הוגנות.",
        "אנחנו לא מוכרים פרטים אישיים, לא מציגים פרסומות ולא משתמשים בכלי מעקב.",
        "אין חובה חוקית למסור לנו פרטים. בלי אימייל ומספר טלפון אי אפשר לפתוח פרופיל, אבל אפשר לצפות בדירוג.",
      ],
    },
    {
      heading: "מי רואה את זה",
      items: [
        "כולם, גם בלי להתחבר: שמות, תמונות, דירוגים, משחקים וסטטיסטיקות.",
        "שחקנים מחוברים: מי נמצא במועדון עכשיו. זה נקבע לפי \"אני כאן\" ולפי משחקים שנרשמו בשעה האחרונה.",
        "יריב/ה שרשמו משחק נגדך: קישור שפותח שיחת וואטסאפ עם המספר שלך, כל עוד המשחק ממתין לאישור שלך.",
        `מנהלי האפליקציה: גם אימייל, מספר טלפון, התמונה המלאה, זמני כניסה${prizes ? ", נקודות ופרסים שמומשו" : ""}.`,
        "הסיבה שכתבת לערעור: השחקן/ית השני/ה במשחק ומנהלי האפליקציה.",
        "מי שבחרת לעקוב אחריהם לא מקבלים על כך הודעה, והרשימה לא מוצגת לשחקנים אחרים.",
      ],
    },
    {
      heading: "השירותים שלנו",
      items: [
        "Supabase שומרת את המידע ומטפלת בכניסה (שרתים בגרמניה). Vercel מפעילה את האתר. Resend שולחת את המיילים. Apple, Google או Mozilla מעבירות את ההתראות, לפי הדפדפן שלך.",
        "לכן הפרטים נשמרים ומעובדים מחוץ לישראל. כל שירות מקבל רק את מה שדרוש לו.",
        "ייתכן שנמסור פרטים גם אם החוק מחייב אותנו.",
      ],
    },
    {
      heading: "עוגיות (Cookies)",
      items: ["אנחנו משתמשים רק במה שהאפליקציה צריכה: עוגיות ששומרות על החיבור ועל השפה, והגדרות קטנות שנשמרות בדפדפן."],
    },
    {
      heading: "הבחירות שלך",
      items: [
        "בהגדרות הפרופיל אפשר לשנות שם, מספר טלפון ותמונה, ולכבות התראות ומיילים.",
        "אפשר לבקש לראות את הפרטים שאנחנו שומרים עליך, לתקן אותם או למחוק אותם, גם אם אף פעם לא נכנסת לאפליקציה. נענה תוך 30 יום.",
        "כשאנחנו מוחקים פרופיל, אנחנו מוחקים את האימייל, מספר הטלפון והתמונה ומסירים את השם. תוצאות המשחקים נשארות בלי השם, כי הדירוג של שחקנים אחרים תלוי בהן.",
        "הפרטים נשמרים כל עוד הפרופיל קיים.",
        `לבקשות: ${contactLine("he", club)}`,
        "אפשר גם להגיש תלונה לרשות להגנת הפרטיות.",
      ],
    },
    {
      heading: "שינויים",
      items: [
        "אם נשנה את המדיניות, הגרסה העדכנית תהיה כאן. על שינוי חשוב נודיע באפליקציה.",
        "אם יש הבדל בין הגרסה בעברית לגרסה באנגלית, הגרסה בעברית היא הקובעת.",
      ],
    },
  ],
});
