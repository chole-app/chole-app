import { type ClubDetails, contactLine, operatorLine } from "./club-details";
import type { Locale } from "./i18n";
import type { LegalDoc } from "./legal";

// Terms and conditions of the prizes (/prizes/terms). Kept out of the dictionaries, which every page loads.
// The scoring itself is on the rules page, written from the live settings.

export const PRIZE_TERMS_UPDATED = "2027-01-01";

/**
 * `disputeHours`: how long a match can be disputed (0 = points can be used right away).
 * `staff`: the reader is club staff. Only they are told that staff can't redeem prizes.
 */
export function prizeTerms(locale: Locale, disputeHours: number, club: ClubDetails, staff = false): LegalDoc {
  return locale === "he" ? hebrew(disputeHours, club, staff) : english(disputeHours, club, staff);
}

const english = (h: number, club: ClubDetails, staff: boolean): LegalDoc => ({
  title: "Prize terms and conditions",
  sections: [
    {
      heading: "Who can take part",
      items: [
        operatorLine("en", "The prizes are run by", club),
        "Every player with an active profile in the app takes part.",
        ...(staff ? ["Club staff can't redeem prizes."] : []),
      ],
    },
    {
      heading: "Points",
      items: [
        'Points are earned only by playing matches, as explained in "How it works". There is no draw and no element of chance.',
        "Points can't be bought, sold, transferred to another player or exchanged for money.",
        ...(h > 0 ? [`Points from a match can be used only after the time to dispute it has passed (currently ${h === 1 ? "1 hour" : `${h} hours`} after it is confirmed).`] : []),
        "Points never expire. Points you haven't used stay available in the following years, as long as the club runs the prizes.",
      ],
    },
    {
      heading: "Prizes",
      items: [
        "Prizes are redeemed in the app and collected at the club, by showing the redemption on your phone.",
        "The number of prizes each month is limited, and they go to whoever redeems first. A prize can run out before the quantity shown in the app is used up.",
        "Some prizes have a limit per player, shown next to the prize.",
        "A prize can't be exchanged for money or transferred to someone else.",
        "A membership discount is for one month. A discount coupon is for one purchase.",
        "If the club can't supply a prize that was redeemed, it will offer a similar one or return the points.",
      ],
    },
    {
      heading: "Fair play",
      items: [
        "Only real matches, with their real result, may be logged.",
        "The club can correct or cancel a match that was logged wrongly, together with its points, and cancel a prize that hasn't been collected yet if it was redeemed with points from matches that didn't take place.",
      ],
    },
    {
      heading: "Changes",
      items: [
        "The club can change the prizes, how points are earned and these terms. The current version is always in the app.",
        "A change to how points are earned starts on the 1st of the next month. Points you already earned don't change.",
        "The number of points a prize costs can change at any time. What counts is the price shown when you redeem it.",
        "A prize that was already redeemed will be given even if the prizes change later.",
        "The club can decide to end the prizes. It will say so in the app at least 30 days before.",
        "If the prizes end, points can be used until the date the club announced, while prizes last. After that, unused points are cancelled, with no payment for them. Prizes that were already redeemed will still be given.",
      ],
    },
    {
      heading: "Privacy",
      items: [
        "Names and matches are shown in the app, also to visitors who aren't signed in.",
        "Only you and the app's admins can see how many points you have and which prizes you redeemed.",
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

const hebrew = (h: number, club: ClubDetails, staff: boolean): LegalDoc => ({
  title: "תקנון הפרסים",
  sections: [
    {
      heading: "מי משתתף",
      items: [
        operatorLine("he", "הפרסים מופעלים על ידי", club),
        "כל מי שיש להם פרופיל פעיל באפליקציה משתתפים.",
        ...(staff ? ["צוות המועדון לא מממש פרסים."] : []),
      ],
    },
    {
      heading: "נקודות",
      items: [
        'נקודות נצברות רק ממשחקים, כמו שמוסבר בעמוד "איך זה עובד". אין הגרלה ואין מרכיב של מזל.',
        "אי אפשר לקנות נקודות, למכור אותן, להעביר אותן לאחרים או להמיר אותן בכסף.",
        ...(h > 0 ? [`אפשר להשתמש בנקודות ממשחק רק אחרי שעבר הזמן לערער עליו (כרגע ${h === 1 ? "שעה" : h === 2 ? "שעתיים" : `${h} שעות`} מרגע שאושר).`] : []),
        "לנקודות אין תאריך תפוגה. נקודות שלא נוצלו נשארות גם לשנים הבאות, כל עוד המועדון מפעיל את הפרסים.",
      ],
    },
    {
      heading: "פרסים",
      items: [
        "מממשים פרס באפליקציה ומקבלים אותו במועדון, בהצגת המימוש בטלפון.",
        "מספר הפרסים בכל חודש מוגבל, וכל הקודם זוכה. פרס יכול להיגמר גם לפני שנוצלה כל הכמות שמוצגת באפליקציה.",
        "לחלק מהפרסים יש מגבלה לכל שחקן/ית, והיא מוצגת ליד הפרס.",
        "אי אפשר להמיר פרס בכסף או להעביר אותו לאחרים.",
        "הנחה על מנוי היא לחודש אחד. קופון הנחה הוא לקנייה אחת.",
        "אם המועדון לא יכול לספק פרס שמומש, הוא יציע פרס דומה או יחזיר את הנקודות.",
      ],
    },
    {
      heading: "משחק הוגן",
      items: [
        "מותר לרשום רק משחקים אמיתיים, עם התוצאה האמיתית.",
        "המועדון יכול לתקן או לבטל משחק שנרשם לא נכון, יחד עם הנקודות שלו, ולבטל פרס שעוד לא נמסר אם הוא מומש בנקודות ממשחקים שלא התקיימו.",
      ],
    },
    {
      heading: "שינויים",
      items: [
        "המועדון יכול לשנות את הפרסים, את הדרך לצבור נקודות ואת התקנון. הגרסה העדכנית נמצאת תמיד באפליקציה.",
        "שינוי בדרך לצבור נקודות חל מה-1 בחודש הבא. נקודות שכבר נצברו לא משתנות.",
        "המחיר של פרס בנקודות יכול להשתנות בכל זמן. קובע המחיר שמוצג ברגע המימוש.",
        "פרס שכבר מומש יימסר גם אם הפרסים ישתנו אחר כך.",
        "המועדון יכול להחליט להפסיק את הפרסים. הוא יודיע על כך באפליקציה לפחות 30 יום מראש.",
        "אם הפרסים מופסקים, אפשר להשתמש בנקודות עד התאריך שהמועדון הודיע עליו, כל עוד יש פרסים במלאי. אחרי התאריך הזה נקודות שלא נוצלו מתבטלות, בלי תשלום עליהן. פרסים שכבר מומשו יימסרו.",
      ],
    },
    {
      heading: "פרטיות",
      items: [
        "שמות ומשחקים מוצגים באפליקציה, גם למי שלא מחוברים.",
        "הנקודות שצברת והפרסים שמימשת מוצגים רק לך ולמנהלי האפליקציה.",
      ],
    },
    {
      heading: "כללי",
      items: [
        "על התקנון חל הדין הישראלי. אין בו כדי לגרוע מזכויות שניתנות לפי חוק.",
        "אם יש הבדל בין הגרסה בעברית לגרסה באנגלית, הגרסה בעברית היא הקובעת.",
        `שאלות? ${contactLine("he", club)}`,
      ],
    },
  ],
});
