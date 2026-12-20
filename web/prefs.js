'use strict';
// Language and appearance. Loaded first so the page never flashes the wrong theme.
const prefs=(()=>{
  const languages={en:'English',bn:'বাংলা',hi:'हिन्दी'},themes=['system','light','dark'];
  const load=(key,allowed,fallback)=>{
    try { const v=JSON.parse(localStorage.getItem('bl:'+key)); return allowed.includes(v)?v:fallback; } catch { return fallback; }
  };
  const root=document.documentElement,system=matchMedia('(prefers-color-scheme: dark)');
  const state={languages,lang:load('lang',Object.keys(languages),'en'),theme:load('theme',themes,'light')};
  function paint() {
    const dark=state.theme==='dark'||(state.theme==='system'&&system.matches);
    root.dataset.theme=dark?'dark':'light';
    root.lang=state.lang==='en'?'en-IN':state.lang;
    document.querySelector('meta[name=theme-color]')?.setAttribute('content',dark?'#0f1c2b':'#f9faf9');
  }
  state.set=(key,value)=>{
    state[key]=value;
    try { localStorage.setItem('bl:'+key,JSON.stringify(value)); } catch {}
    paint();
  };
  system.addEventListener('change',paint);
  paint();
  return state;
})();

// English | Bengali | Hindi. "#" stands for a number. Text without an entry stays in English.
const phrases=`
Browse|খুঁজুন|खोजें
Saved|সংরক্ষিত|सहेजी गई
My activity|আমার কার্যকলাপ|मेरी गतिविधि
List|বিক্রি|बेचें
a book|করুন|किताब
Campus marketplace|ক্যাম্পাস বাজার|कैंपस बाज़ार
Winter Book Swap|শীতের বই বিনিময়|सर्दियों की किताब अदला-बदली
Buy, sell, exchange or donate textbooks on campus.|ক্যাম্পাসে পাঠ্যবই কিনুন, বিক্রি করুন, বিনিময় বা দান করুন।|कैंपस में किताबें खरीदें, बेचें, बदलें या दान करें।
Title, author or campus|বইয়ের নাম, লেখক বা ক্যাম্পাস|किताब, लेखक या कैंपस
All colleges|সব কলেজ|सभी कॉलेज
Browse books|বই দেখুন|किताबें देखें
Saved books|সংরক্ষিত বই|सहेजी गई किताबें
Filters|ফিল্টার|फ़िल्टर
Filter books|বই ফিল্টার করুন|किताबें फ़िल्टर करें
Newest first|নতুন আগে|नई पहले
Lowest price|কম দাম আগে|कम दाम पहले
Highest price|বেশি দাম আগে|ज़्यादा दाम पहले
Clear filters|ফিল্টার মুছুন|फ़िल्टर हटाएँ
Clear search and filters|খোঁজ ও ফিল্টার মুছুন|खोज और फ़िल्टर हटाएँ
Apply filters|ফিল্টার প্রয়োগ করুন|फ़िल्टर लगाएँ
Reset|রিসেট|रीसेट
Condition|অবস্থা|हालत
Any condition|যেকোনো অবস্থা|कोई भी हालत
Like new|নতুনের মতো|नई जैसी
Good|ভালো|अच्छी
Fair|মোটামুটি|ठीक-ठाक
Well worn|বেশ পুরোনো|काफ़ी पुरानी
Offer type|অফারের ধরন|ऑफ़र का प्रकार
All offers|সব অফার|सभी ऑफ़र
For sale|বিক্রির জন্য|बिक्री के लिए
Book exchange|বই বিনিময়|किताब अदला-बदली
Free donation|বিনামূল্যে দান|मुफ़्त दान
Exchange|বিনিময়|अदला-बदली
Free|বিনামূল্যে|मुफ़्त
Maximum price (₹)|সর্বোচ্চ দাম (₹)|अधिकतम दाम (₹)
Any price|যেকোনো দাম|कोई भी दाम
Hide sample listings|নমুনা বই লুকান|नमूना किताबें छिपाएँ
Course|কোর্স|कोर्स
Any course|যেকোনো কোর্স|कोई भी कोर्स
Semester|সেমিস্টার|सेमेस्टर
Any semester|যেকোনো সেমিস্টার|कोई भी सेमेस्टर
Semester #|সেমিস্টার #|सेमेस्टर #
Set of # books|#টি বইয়ের সেট|# किताबों का सेट
Books in this set|এই সেটের বই|इस सेट की किताबें
No books match those filters.|এই ফিল্টারে কোনো বই মেলেনি।|इन फ़िल्टर से कोई किताब नहीं मिली।
No available books yet. List the first one on your campus.|এখনও কোনো বই নেই। আপনার ক্যাম্পাসের প্রথম বইটি দিন।|अभी कोई किताब नहीं है। अपने कैंपस की पहली किताब डालें।
Save a book with the bookmark icon to find it here.|বুকমার্ক চিহ্নে চাপ দিলে বই এখানে থাকবে।|बुकमार्क चिह्न दबाएँ, किताब यहाँ मिलेगी।
Alert me about this search|এই খোঁজের জন্য জানান|इस खोज की सूचना दें
Sample|নমুনা|नमूना
Yours|আপনার|आपकी
Reserved|সংরক্ষণ করা|आरक्षित
Available|পাওয়া যাচ্ছে|उपलब्ध
Handed over|হস্তান্তর হয়েছে|सौंप दी गई
Hidden|লুকানো|छिपी हुई
Book details|বইয়ের বিবরণ|किताब का विवरण
Seller’s notes|বিক্রেতার কথা|विक्रेता की टिप्पणी
Request campus pickup|ক্যাম্পাসে নেওয়ার অনুরোধ|कैंपस में लेने का अनुरोध
Inspect the book and pay in person.|বই দেখে হাতে হাতে টাকা দিন।|किताब देखकर सामने ही भुगतान करें।
View my listings|আমার বইগুলি দেখুন|मेरी किताबें देखें
Withdraw listing|বইটি তুলে নিন|किताब हटाएँ
Back to details|বিবরণে ফিরুন|विवरण पर लौटें
Share|শেয়ার|शेयर करें
Share this book|বইটি শেয়ার করুন|किताब शेयर करें
Link|লিংক|लिंक
Copy link|লিংক কপি করুন|लिंक कॉपी करें
Link copied|লিংক কপি হয়েছে|लिंक कॉपी हो गया
Share on WhatsApp|হোয়াটসঅ্যাপে শেয়ার|व्हाट्सऐप पर शेयर करें
More ways to share|শেয়ারের আরও উপায়|शेयर करने के और तरीके
Edit listing|বিবরণ বদলান|विवरण बदलें
Save changes|পরিবর্তন সংরক্ষণ|बदलाव सहेजें
Listing updated|বিবরণ বদলানো হয়েছে|विवरण बदल गया
Report listing|অভিযোগ করুন|शिकायत करें
Report buyer|ক্রেতার বিরুদ্ধে অভিযোগ|खरीदार की शिकायत करें
Report seller|বিক্রেতার বিরুদ্ধে অভিযোগ|विक्रेता की शिकायत करें
What is wrong?|কী সমস্যা?|क्या गड़बड़ है?
Choose a reason|কারণ বেছে নিন|कारण चुनें
Fake or misleading|ভুয়া বা বিভ্রান্তিকর|नकली या भ्रामक
Wrong or copied photos|ভুল বা নকল ছবি|गलत या कॉपी की गई फ़ोटो
Offensive or personal content|আপত্তিকর বা ব্যক্তিগত তথ্য|आपत्तिजनक या निजी जानकारी
Not a textbook|পাঠ্যবই নয়|पाठ्यपुस्तक नहीं है
Did not turn up|দেখা করতে আসেননি|मिलने नहीं आए
Unsafe behaviour|অনিরাপদ আচরণ|असुरक्षित व्यवहार
Details (optional)|বিবরণ (ঐচ্ছিক)|विवरण (वैकल्पिक)
Send report|অভিযোগ পাঠান|शिकायत भेजें
Report sent. Thank you.|অভিযোগ পাঠানো হয়েছে। ধন্যবাদ।|शिकायत भेज दी गई। धन्यवाद।
Meeting point|দেখা করার জায়গা|मिलने की जगह
Library entrance|লাইব্রেরির প্রবেশপথ|लाइब्रेरी का प्रवेश द्वार
Student centre|ছাত্র কেন্দ্র|छात्र केंद्र
Main gate|প্রধান ফটক|मुख्य द्वार
Pickup date|নেওয়ার তারিখ|लेने की तारीख
Time (IST)|সময় (ভারতীয়)|समय (भारतीय)
#am|সকাল #টা|सुबह # बजे
# am|সকাল #টা|सुबह # बजे
# pm|বিকেল #টা|दोपहर # बजे
Send request|অনুরোধ পাঠান|अनुरोध भेजें
Request sent|অনুরোধ পাঠানো হয়েছে|अनुरोध भेज दिया गया
Pickup requested|নেওয়ার অনুরোধ এসেছে|लेने का अनुरोध आया है
Pickup confirmed|দেখা করা নিশ্চিত|मुलाकात पक्की
Awaiting seller|বিক্রেতার উত্তরের অপেক্ষা|विक्रेता के जवाब का इंतज़ार
Another request accepted|অন্য অনুরোধ গ্রহণ হয়েছে|दूसरा अनुरोध स्वीकार हुआ
Expired|মেয়াদ শেষ|समय बीत गया
Cancelled by buyer|ক্রেতা বাতিল করেছেন|खरीदार ने रद्द किया
Cancelled by seller|বিক্রেতা বাতিল করেছেন|विक्रेता ने रद्द किया
Accept pickup|অনুরোধ গ্রহণ করুন|अनुरोध स्वीकारें
Confirm pickup|নিশ্চিত করুন|पक्का करें
Cancel pickup|দেখা করা বাতিল|मुलाकात रद्द करें
Cancel request|অনুরোধ বাতিল|अनुरोध रद्द करें
Cancel pickup?|দেখা করা বাতিল করবেন?|मुलाकात रद्द करें?
Cancel request?|অনুরোধ বাতিল করবেন?|अनुरोध रद्द करें?
Cancelled|বাতিল হয়েছে|रद्द हो गया
Keep it|থাক|रहने दें
Suggest another time|অন্য সময় বলুন|दूसरा समय सुझाएँ
New time suggested|নতুন সময় প্রস্তাব এসেছে|नया समय सुझाया गया है
You suggested a new time|আপনি নতুন সময় বলেছেন|आपने नया समय सुझाया है
The current time stays until the other person agrees.|অন্যজন রাজি না হওয়া পর্যন্ত আগের সময়ই থাকবে।|दूसरे के मानने तक पुराना समय ही रहेगा।
Agree|রাজি|सहमत
Keep old time|আগের সময় থাক|पुराना समय रखें
Take back suggestion|প্রস্তাব ফিরিয়ে নিন|सुझाव वापस लें
Send suggestion|প্রস্তাব পাঠান|सुझाव भेजें
Suggestion sent|প্রস্তাব পাঠানো হয়েছে|सुझाव भेज दिया गया
New time agreed|নতুন সময় ঠিক হয়েছে|नया समय तय हुआ
The old time stays|আগের সময়ই থাকল|पुराना समय ही रहेगा
Show pickup QR|কিউআর দেখান|क्यूआर दिखाएँ
Verify pickup|কিউআর যাচাই করুন|क्यूआर जाँचें
Confirm book handed over|বই দেওয়া নিশ্চিত করুন|किताब देना पक्का करें
Chat with buyer|ক্রেতার সঙ্গে কথা|खरीदार से बात करें
Chat with seller|বিক্রেতার সঙ্গে কথা|विक्रेता से बात करें
Chat with buyer (# new)|ক্রেতার সঙ্গে কথা (#টি নতুন)|खरीदार से बात करें (# नए)
Chat with seller (# new)|বিক্রেতার সঙ্গে কথা (#টি নতুন)|विक्रेता से बात करें (# नए)
Message|বার্তা|संदेश
Send message|বার্তা পাঠান|संदेश भेजें
Rate buyer|ক্রেতাকে রেটিং দিন|खरीदार को रेटिंग दें
Rate seller|বিক্রেতাকে রেটিং দিন|विक्रेता को रेटिंग दें
Submit rating|রেটিং জমা দিন|रेटिंग भेजें
Refresh|রিফ্রেশ|रीफ़्रेश
Selling (#)|বিক্রি (#)|बिक्री (#)
Buying (#)|কেনা (#)|खरीद (#)
Books back in use|আবার কাজে লাগা বই|फिर काम आई किताबें
All handovers|মোট হস্তান্তর|कुल सौंपी गई
Your handovers|আপনার হস্তান্তর|आपकी सौंपी गई
Estimated savings|আনুমানিক সাশ্রয়|अनुमानित बचत
All listings|সব বই|सभी किताबें
Needs reply|উত্তর দিতে হবে|जवाब देना है
Practice|অনুশীলন|अभ्यास
No pickup requests yet.|এখনও কোনো অনুরোধ নেই।|अभी कोई अनुरोध नहीं है।
No pickup requests yet|এখনও কোনো অনুরোধ নেই|अभी कोई अनुरोध नहीं है
No books listed yet|এখনও কোনো বই দেননি|अभी कोई किताब नहीं डाली
List a book|বই বিক্রি করুন|किताब बेचें
Photos|ছবি|फ़ोटो
Details|বিবরণ|विवरण
Review|যাচাই|जाँच
Front cover|সামনের মলাট|सामने का कवर
Back cover|পিছনের মলাট|पीछे का कवर
Spine|বাঁধাই|किताब की पीठ
Page or damage|পাতা বা ক্ষতি|पन्ना या नुकसान
Front|সামনে|सामने
Back|পিছনে|पीछे
Page / wear|পাতা / দাগ|पन्ना / निशान
Take photo|ছবি তুলুন|फ़ोटो लें
Retake|আবার তুলুন|दोबारा लें
Choose file|ফাইল বাছুন|फ़ाइल चुनें
Next photo|পরের ছবি|अगली फ़ोटो
Continue to details|বিবরণে যান|विवरण पर जाएँ
Discard draft|খসড়া মুছুন|मसौदा हटाएँ
What are you listing?|কী দিচ্ছেন?|क्या डाल रहे हैं?
One book|একটি বই|एक किताब
A set of books|বইয়ের সেট|किताबों का सेट
Books in this set, one on each line|সেটের বই, প্রতি লাইনে একটি|सेट की किताबें, हर लाइन में एक
Listing type|ধরন|प्रकार
Book title|বইয়ের নাম|किताब का नाम
Author|লেখক|लेखक
Edition|সংস্করণ|संस्करण
Asking price (₹)|আপনার দাম (₹)|आपका दाम (₹)
New-copy price (₹, optional)|নতুন বইয়ের দাম (₹, ঐচ্ছিক)|नई किताब का दाम (₹, वैकल्पिक)
College|কলেজ|कॉलेज
Course (optional)|কোর্স (ঐচ্ছিক)|कोर्स (वैकल्पिक)
Semester (optional)|সেমিস্টার (ঐচ্ছিক)|सेमेस्टर (वैकल्पिक)
Book wanted in return|বদলে যে বই চান|बदले में चाहिए
Choose the actual condition|আসল অবস্থা বাছুন|सही हालत चुनें
Notes on wear (optional)|দাগ বা ক্ষতির কথা (ঐচ্ছিক)|निशान या नुकसान (वैकल्पिक)
Review listing|যাচাই করুন|जाँच करें
Edit photos|ছবি বদলান|फ़ोटो बदलें
Edit details|বিবরণ বদলান|विवरण बदलें
Create listing|বইটি প্রকাশ করুন|किताब डालें
Book listed|বই দেওয়া হয়েছে|किताब डल गई
View my activity|আমার কার্যকলাপ দেখুন|मेरी गतिविधि देखें
Saving…|সংরক্ষণ হচ্ছে…|सहेजा जा रहा है…
Wishlist alerts|পছন্দের বইয়ের খবর|मनपसंद किताब की सूचना
+ New alert|+ নতুন খবর|+ नई सूचना
Create alert|তৈরি করুন|बनाएँ
Remove|সরান|हटाएँ
# match|#টি মিলেছে|# मिली
# matches|#টি মিলেছে|# मिलीं
# new / # match|#টি নতুন / #টি মিলেছে|# नई / # मिली
# new / # matches|#টি নতুন / #টি মিলেছে|# नई / # मिलीं
Account|অ্যাকাউন্ট|खाता
Sign in|সাইন ইন|साइन इन
Sign out|সাইন আউট|साइन आउट
Create account|অ্যাকাউন্ট খুলুন|खाता बनाएँ
Forgot password|পাসওয়ার্ড ভুলে গেছি|पासवर्ड भूल गए
Email|ইমেল|ईमेल
Password|পাসওয়ার্ড|पासवर्ड
Local demo|লোকাল ডেমো|लोकल डेमो
Language|ভাষা|भाषा
Appearance|রঙের ধরন|रंग-रूप
Same as device|ফোনের মতো|डिवाइस जैसा
Light|হালকা|हल्का
Dark|গাঢ়|गहरा
Email alerts|ইমেলে খবর|ईमेल सूचना
Turn on|চালু করুন|चालू करें
Turn off|বন্ধ করুন|बंद करें
Install on your phone|ফোনে ইনস্টল করুন|फ़ोन पर इंस्टॉल करें
Add BookLoop to your home screen.|হোম স্ক্রিনে BookLoop যোগ করুন।|होम स्क्रीन पर BookLoop जोड़ें।
Open your browser menu and choose Add to Home screen.|ব্রাউজারের মেনু থেকে "হোম স্ক্রিনে যোগ করুন" বাছুন।|ब्राउज़र मेन्यू में "होम स्क्रीन पर जोड़ें" चुनें।
Install|ইনস্টল|इंस्टॉल
Seller has a college email|বিক্রেতার কলেজের ইমেল আছে|विक्रेता का कॉलेज ईमेल है
Buyer has a college email|ক্রেতার কলেজের ইমেল আছে|खरीदार का कॉलेज ईमेल है
Your account has a college email|আপনার কলেজের ইমেল আছে|आपका कॉलेज ईमेल है
Delete my account|আমার অ্যাকাউন্ট মুছুন|मेरा खाता हटाएँ
Delete my account?|অ্যাকাউন্ট মুছবেন?|खाता हटाएँ?
Keep my account|অ্যাকাউন্ট থাক|खाता रहने दें
Type DELETE to confirm|নিশ্চিত করতে DELETE লিখুন|पक्का करने के लिए DELETE लिखें
This removes your listings, photos, messages, ratings you gave, alerts and bookmarks. Open pickups are cancelled. It cannot be undone.|এতে আপনার বই, ছবি, বার্তা, দেওয়া রেটিং, খবর ও বুকমার্ক মুছে যাবে। চলতি দেখা করা বাতিল হবে। এটি আর ফেরানো যাবে না।|इससे आपकी किताबें, फ़ोटो, संदेश, दी गई रेटिंग, सूचनाएँ और बुकमार्क हट जाएँगे। चालू मुलाकातें रद्द होंगी। इसे वापस नहीं किया जा सकता।
Account deleted|অ্যাকাউন্ট মোছা হয়েছে|खाता हटा दिया गया
Review reports (#)|অভিযোগ দেখুন (#)|शिकायतें देखें (#)
Review reports|অভিযোগ দেখুন|शिकायतें देखें
Nothing to review|দেখার কিছু নেই|देखने को कुछ नहीं है
Campus pickup only|শুধু ক্যাম্পাসে হাতে হাতে|केवल कैंपस में
Done|হয়ে গেছে|हो गया
Close|বন্ধ করুন|बंद करें
Book saved|বই সংরক্ষণ হয়েছে|किताब सहेजी गई
Removed from saved books|সংরক্ষিত বই থেকে সরানো হয়েছে|सहेजी गई से हटाई गई
Choose a future pickup time in India.|ভারতীয় সময়ে পরের কোনো সময় বাছুন।|भारतीय समय में आगे का समय चुनें।
Fill in all required details.|সব দরকারি তথ্য দিন।|सभी ज़रूरी जानकारी भरें।
Remove phone numbers, email addresses, handles and links.|ফোন নম্বর, ইমেল, আইডি ও লিংক সরান।|फ़ोन नंबर, ईमेल, आईडी और लिंक हटाएँ।`;
const dictionary=new Map(phrases.trim().split('\n').map(line=>{
  const [en,bn,hi]=line.split('|');
  return [en,{bn,hi}];
}));
function translate(text) {
  const one=value=>{
    const key=value.trim(),numbers=key.match(/\d+/g)||[];
    let found=dictionary.get(key)?.[prefs.lang];
    if(!found&&numbers.length) {
      let i=0;
      found=dictionary.get(key.replace(/\d+/g,'#'))?.[prefs.lang]?.replace(/#/g,()=>numbers[i++]);
    }
    return found?value.replace(key,()=>found):value;
  };
  const whole=one(text);
  return whole!==text?whole:text.split(/( · )/).map(one).join('');
}
// Translate only BookLoop's own words. Titles, notes and messages stay exactly as written.
const rawText='[data-raw],.title,.author,.notes,.bubble,textarea,script,style';
function localize(node) {
  if(prefs.lang==='en') return;
  if(node.nodeType===3) {
    if(node.parentElement?.closest(rawText)) return;
    const next=translate(node.nodeValue);
    if(next!==node.nodeValue) node.nodeValue=next;
    return;
  }
  if(node.nodeType!==1||node.matches('script,style')) return;
  for(const el of [node,...node.querySelectorAll('[placeholder],[aria-label]')])
    for(const name of ['placeholder','aria-label']) {
      const value=el.getAttribute(name);
      if(value&&translate(value)!==value) el.setAttribute(name,translate(value));
    }
  for(const child of [...node.childNodes]) localizeText(child);
}
function localizeText(node) {
  if(node.nodeType===3) return localize(node);
  if(node.nodeType===1&&!node.matches(rawText)) for(const child of [...node.childNodes]) localizeText(child);
}
new MutationObserver(changes=>{
  for(const c of changes) c.type==='characterData'?localize(c.target):c.addedNodes.forEach(localize);
}).observe(document.documentElement,{childList:true,subtree:true,characterData:true});
