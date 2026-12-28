/* "Did you understand this mitzvah?" questions, written one by one and keyed by P/N reference (issue #1577).
 * Checked against Rambam, Sefer HaMitzvos; see "Understanding questions" in CONTENT-SOURCES.md.
 * A mitzvah without an entry shows no question. Never generate questions or choices automatically.
 *
 *  ask      the question
 *  choices  exactly three; THE FIRST ONE IS THE RIGHT ONE (the page mixes the order)
 *  hint     shown after a wrong choice; must not give the answer
 *  why      shown after the right choice
 *  words    for a card with one Hebrew word: two other mitzvos whose reviewed meanings are the wrong choices.
 *           Only the same day's or earlier mitzvos, and never a meaning that could also be right.
 */
(function(root){
 'use strict';
 const questions={
  // Sunday, Dec 27
  P180:{ask:'Two witnesses say they saw a man borrow $100, so beis din rules that he must pay. Then two other witnesses prove that the first two were with them somewhere else at that time. What does the Torah say?',
   choices:['The first two must pay him the $100','They pay nothing, since he did not pay yet','They only have to say sorry'],
   hint:'Think about what they planned to do to him.',why:'They get what they planned to do to him. This is only for witnesses proven to have been somewhere else, not for every false witness.',words:['N285','N288']},
  // Monday, Dec 28
  P174:{ask:'The Great Beis Din rules that something is not allowed. What must we do?',
   choices:['Listen and follow the ruling','Follow it only if we agree','Look for someone who will say yes'],
   hint:'Does this mitzvah depend on what we think?',why:'The Torah tells us to follow what the Great Beis Din teaches.',words:['P180','N313']},
  N312:{ask:'Someone does not understand a ruling of the Great Beis Din. What may he not do?',
   choices:['Go against the ruling','Ask a question about it','Learn the halacha again'],
   hint:'Learning and asking are good. What is not?',why:'He may ask and learn, but he may not go against the ruling.',words:['N285','N314']},
  N313:{ask:'Which one is adding to the Torah?',
   choices:['Making up a new mitzvah and saying it is from the Torah','Doing a mitzvah with extra happiness','Learning extra Torah every day'],
   hint:'Which one changes what the Torah commands?',why:'We may not make up a mitzvah and say the Torah commands it.',words:['N314','P174']},
  N314:{ask:'Which one is taking away from the Torah?',
   choices:['Saying that one of its mitzvos does not count','Forgetting a word you learned','Asking why we do a mitzvah'],
   hint:'Which one changes what the Torah commands?',why:'Every mitzvah in the Torah counts. We may not take one away.',words:['N313','P180']},
  // Tuesday, Dec 29
  N318:{ask:'A boy is very upset with his father. What does this mitzvah say he may not do?',
   choices:['Curse him','Ask to talk about it later','Tell him politely that he is sad'],
   hint:'Think about which words are never allowed.',why:'Even when he is upset, he may not curse his father or mother.',words:['P174','P180']},
  N319:{ask:'Whom does this mitzvah say a child may not hit?',
   choices:['His father or his mother','Only his father','Only his mother'],
   hint:'Look again at the sentence above the picture.',why:'It is forbidden to hit either one.',words:['N285','N313']},
  P210:{ask:'Your mother is thirsty. How can you do this mitzvah?',
   choices:['Bring her a drink','Tell her where the cups are','Wait for someone else to help'],
   hint:'What would help her the most?',why:'Honoring parents means helping them, like bringing them food and drink.',words:['N318','P174']},
  P211:{ask:'Your father has his own special chair. What does this mitzvah teach you?',
   choices:['Do not sit in his place','Sit there if you got there first','Sit there when he is not looking'],
   hint:'How do we show awe and respect?',why:'One way to show awe and respect is not to sit in his place.',words:['N318','N314']},
  // Wednesday, Dec 30
  N195:{ask:'The Torah tells about one special case, the rebellious son (ben sorer u’moreh). Which story is like his?',
   choices:['A boy steals his father’s money, buys meat and wine, and eats and drinks wildly with a bad group','A boy is very hungry after school and eats a big supper very fast','A boy takes extra meat and grape juice at the Shabbos meal with his family'],
   hint:'Eating a lot is not enough. Which story has other wrong things in it too?',why:'This mitzvah is about that special case, with many exact conditions. Being hungry or eating a lot does not make a boy the rebellious son.',words:['N318','P174']},
  P37:{ask:'A regular kohen’s father passed away. What does the Torah tell the kohen?',
   choices:['He must help bury him, even though he becomes tamei','He must stay away, so that he stays tahor','He can choose whichever one he wants'],
   hint:'This is a mitzvah for him to do.',why:'For the close relatives the Torah lists, becoming tamei is a mitzvah, not a choice.',words:['P210','N195']},
  // Thursday, Dec 31
  N168:{ask:'The Kohen Gadol’s father passed away. May the Kohen Gadol touch the body?',
   choices:['No, not even for his father','Yes, because it is his father','Yes, if he goes to the mikvah after'],
   hint:'The Kohen Gadol has a stricter rule than a regular kohen.',why:'The Kohen Gadol may not become tamei even for his father or mother.',words:['P37','P174']},
  // Friday, Jan 1
  N167:{ask:'There is a dead body inside a house. What may the Kohen Gadol not do?',
   choices:['Go into the house, even without touching anything','Daven for the family in his own home','Send the family a kind message'],
   hint:'Think about being under the same roof.',why:'He may not be under the same roof, even if he touches nothing.',words:['N168','P37']},
  // Shabbos, Jan 2
  N166:{ask:'A regular kohen’s neighbor passed away, and other people are burying him. May the kohen become tamei for him?',
   choices:['No, he is not one of the close relatives','Yes, because he knew him well','Yes, if the family asks him to'],
   hint:'For whom does the Torah let a kohen become tamei?',why:'A regular kohen becomes tamei only in the cases the Torah allows, like his close relatives.',words:['N167','P37']}
 };
 root.FTTSeferQuestions={forRef:ref=>Object.prototype.hasOwnProperty.call(questions,ref)?questions[ref]:null,refs:()=>Object.keys(questions)};
})(typeof window==='object'?window:globalThis);
