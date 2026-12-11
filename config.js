// הגדרות האתר – זה הקובץ היחיד שצריך לערוך אחרי ההתקנה.
window.SUPHERE_CONFIG = {
  // כתובת ה-Web App של Google Apps Script (ראו הוראות ב-README).
  // כל עוד השדה ריק, התוצאות נשמרות רק במכשיר שעליו פתוח האתר (מצב בדיקה).
  SCRIPT_URL: "https://script.google.com/macros/s/AKfycbzDMAwDeeHp7um9BeAdv5-sItYZUva0KwvpKb5waDQtCzojd8Lo1FBrVI-_6M3Zyn6y/exec",

  // האם חניך/ה יכול/ה לגשת שוב לשאלון שכבר סיים/ה (כל ניסיון נשמר בדוח).
  ALLOW_RETAKE: true,

  // משך כל שאלון בדקות. הטיימר מתחיל כשפותחים את השאלון ולא נעצר; בסוף הזמן השאלון מוגש אוטומטית.
  QUIZ_MINUTES: 60,

  // האם להציג לחניך/ה את התשובות הנכונות בסיום שאלון.
  SHOW_ANSWERS_AFTER: true
};
