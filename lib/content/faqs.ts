export type FaqCategory = { category: string; faqs: Array<{ question: string; answer: string }> };

const ENGLISH: FaqCategory[] = [
  {
    category: "Booking & Tickets",
    faqs: [
      {
        question: "How do I book a tour or ticket?",
        answer: "You can easily book a tour or ticket directly on our website. Simply find the activity you want, choose your date and time, and follow the steps to complete your booking. You'll receive a mobile ticket via email that you can show on your smartphone."
      },
      {
        question: "Is my booking confirmed instantly?",
        answer: "Yes, most of our bookings are confirmed instantly after a successful payment. You will receive a booking confirmation email with your tickets and all necessary information right away."
      },
      {
        question: "Do I need to print my ticket?",
        answer: "No, you don't! All our tickets are mobile-friendly. You can simply show the e-ticket on your smartphone or tablet to the tour guide or at the entrance. This makes your experience smooth and hassle-free."
      },
      {
        question: "What is an open ticket and how long is it valid?",
        answer: "An open ticket does not require a specific date and time slot. They are typically valid for one year from the date of purchase. We always recommend checking the 'Details' section on the ticket page for the exact validity period."
      },
      {
        question: "Can I book for someone else?",
        answer: "Yes, you can book on behalf of others. The confirmation will be sent to your email address, and you are responsible for forwarding the tickets and information to the traveler."
      },
      {
        question: "What information is required to make a booking?",
        answer: "We typically require your full name, email address, and phone number to secure a booking. For some tours, additional information like passport details or age might be necessary."
      },
      {
        question: "I haven't received my confirmation email. What should I do?",
        answer: "First, please check your spam or junk folder. If it's not there, it's possible you entered an incorrect email address. Please contact our customer support with your booking reference number or name, and we'll help you resolve the issue."
      },
      {
        question: "Can I make changes to my booking after it's confirmed?",
        answer: "Booking modifications depend on the specific tour's policy. Some bookings can be changed, while others are final. Please check the product page or contact customer support for assistance."
      },
      {
        question: "What is a 'Combi Ticket'?",
        answer: "A Combi Ticket is a bundle of tickets for two or more attractions or tours sold together at a discounted price. It's a great way to save money and plan your itinerary efficiently."
      },
      {
        question: "How do I use my mobile ticket?",
        answer: "Simply show the QR code or barcode on your smartphone at the entrance of the attraction or to your tour guide. There is no need for a physical copy."
      }
    ]
  },
  {
    category: "Payments & Refunds",
    faqs: [
      {
        question: "Are tickets refundable?",
        answer: "Refund policies vary by tour. Most of our tickets are fully refundable if canceled within the free cancellation window. The specific refund details are listed on each product page and in your booking confirmation."
      },
      {
        question: "Can I cancel or reschedule my tickets?",
        answer: "Yes, you can cancel most tickets for free up to 8 hours before the scheduled activity time. To reschedule, you'll need to cancel your original booking and make a new one. Please check the specific policy for your chosen activity."
      },
      {
        question: "Is my payment secure?",
        answer: "Yes, all payments are processed through a secure, encrypted connection. We do not store your credit card information on our servers, ensuring your data is always safe."
      },
      {
        question: "Can I pay with a different currency?",
        answer: "Yes, our website supports multiple currencies. You can change your preferred currency at the top of the page. Your card is charged in US dollars; the exact dollar amount is shown at checkout before you pay."
      },
      {
        question: "Are there any hidden fees?",
        answer: "The price you see on the product page is the final price. It includes all taxes and fees unless otherwise stated. We believe in transparent pricing, so you won't be surprised by any extra charges at checkout."
      },
      {
        question: "I have a discount code. How do I use it?",
        answer: "You can apply your discount code on the checkout page. There will be an option to enter your code, and the discount will be applied to your total price."
      },
      {
        question: "What payment methods do you accept?",
        answer: "We accept major credit and debit cards, including Visa, MasterCard, and American Express. Any eligible wallet options are shown securely by Stripe during checkout."
      },
    ]
  },
  {
    category: "Tours & Activities",
    faqs: [
      {
        question: "What languages do the tour guides speak?",
        answer: "Our tour guides are knowledgeable and multilingual. The languages offered for a specific tour are listed on the tour's product page. English is available on all tours, with many also offering Spanish, French, German, and more."
      },
      {
        question: "What if my tour is canceled by the provider?",
        answer: "In the rare event that a tour is canceled by the provider, we will notify you immediately and provide a full refund. We will also help you find a suitable alternative for your trip."
      },
      {
        question: "Are the tours accessible for people with disabilities?",
        answer: "Accessibility varies by tour. We provide detailed information about accessibility on each product page. If you have specific needs, we recommend contacting our support team before booking to ensure the tour is suitable for you."
      },
      {
        question: "What should I bring on my tour?",
        answer: "The items you should bring depend on the tour. We generally recommend comfortable shoes, a water bottle, and weather-appropriate clothing. Specific recommendations are listed in the 'What to bring' section on each product page."
      },
      {
        question: "Are food and drinks included in the tour price?",
        answer: "Unless specified in the tour's details, food and drinks are not included. Please check the 'What's included' section on the product page for a full list of what is covered."
      },
      {
        question: "How do I find the meeting point for my tour?",
        answer: "The exact meeting point and a map are provided in your booking confirmation email. We recommend arriving at the meeting point at least 15 minutes before the start time."
      },
      {
        question: "Can I bring my children on the tour?",
        answer: "Child-friendly policies vary by tour. Many of our tours are suitable for all ages, while some may have age restrictions. Please check the product page for details and any special rates for children."
      },
      {
        question: "What happens if I'm late for my tour?",
        answer: "Tour operators operate on a strict schedule. If you are late, you may not be able to join the tour and no refund will be issued. We highly recommend arriving on time."
      }
    ]
  },
  {
    category: "Customer Service",
    faqs: [
      {
        question: "How can I contact customer support?",
        answer: "You can contact our customer support team via our contact form on the 'Contact Us' page, by phone, or through our live chat feature. Our team is available from 8:30 to 17:00 EET."
      },
      {
        question: "What are your customer service hours?",
        answer: "Our customer service is available from 8:30 to 17:00 EET, Monday to Friday. We aim to respond to all inquiries within 2 working days."
      },
      {
        question: "Where can I read reviews about your company?",
        answer: "You can find our customer reviews on our website's review section, as well as on platforms like Tripadvisor. We are proud of our high customer satisfaction rating."
      },
      {
        question: "What is your privacy policy?",
        answer: "Our privacy policy outlines how we collect, use, and protect your personal information. You can find the full policy in the footer of our website. We are committed to protecting your data and privacy."
      },
      {
        question: "How do I get an invoice for my booking?",
        answer: "Your booking confirmation email serves as your invoice. If you need a more detailed invoice, please contact our customer support team with your booking details."
      },
    ]
  },
  {
    category: "General Information",
    faqs: [
      {
        question: "Where is your company located?",
        answer: "Our headquarters are based in Egypt. However, as an online platform, we operate globally, providing tours and experiences in many major destinations worldwide."
      },
      {
        question: "How do I create an account?",
        answer: "You can easily create an account on our 'Sign Up' page. Having an account allows you to manage your bookings, save your favorite tours, and speed up the checkout process."
      },
      {
        question: "Can I become an affiliate partner?",
        answer: "Yes, we have an affiliate program for travel bloggers and partners. Please visit our 'Careers' or 'Contact Us' page for more information on how to partner with us."
      },
      {
        question: "How do I stay updated on new tours and deals?",
        answer: "You can sign up for our newsletter at the bottom of our website to receive the latest updates on new tours, exclusive deals, and travel inspiration directly in your inbox."
      },
      {
        question: "Do you offer private tours?",
        answer: "Yes, we offer a selection of private tours for a more personalized experience. You can find these options by filtering your search on our website or by contacting our team for a custom itinerary."
      },
      {
        question: "What is a 'city pass'?",
        answer: "A city pass gives you access to multiple attractions and public transport for a fixed price, usually for a set number of days. It's a convenient and cost-effective way to explore a city."
      },
    ]
  }
];

const GERMAN: FaqCategory[] = [
  {
    category: "Buchung & Tickets",
    faqs: [
      {
        question: "Wie buche ich eine Tour oder ein Ticket?",
        answer: "Sie können eine Tour oder ein Ticket ganz einfach direkt auf unserer Website buchen. Suchen Sie die gewünschte Aktivität, wählen Sie Datum und Uhrzeit und folgen Sie den Schritten, um Ihre Buchung abzuschließen. Sie erhalten ein mobiles Ticket per E-Mail, das Sie auf Ihrem Smartphone vorzeigen können."
      },
      {
        question: "Wird meine Buchung sofort bestätigt?",
        answer: "Ja, die meisten unserer Buchungen werden nach erfolgreicher Zahlung sofort bestätigt. Sie erhalten umgehend eine Buchungsbestätigungs-E-Mail mit Ihren Tickets und allen notwendigen Informationen."
      },
      {
        question: "Muss ich mein Ticket ausdrucken?",
        answer: "Nein, das müssen Sie nicht! Alle unsere Tickets sind mobilfreundlich. Sie können das E-Ticket einfach auf Ihrem Smartphone oder Tablet dem Reiseleiter oder am Eingang vorzeigen. Das macht Ihr Erlebnis unkompliziert und stressfrei."
      },
      {
        question: "Was ist ein offenes Ticket und wie lange ist es gültig?",
        answer: "Ein offenes Ticket erfordert kein bestimmtes Datum und keinen Zeitslot. Sie sind in der Regel ein Jahr ab Kaufdatum gültig. Wir empfehlen, den Abschnitt 'Details' auf der Ticketseite für den genauen Gültigkeitszeitraum zu überprüfen."
      },
      {
        question: "Kann ich für jemand anderen buchen?",
        answer: "Ja, Sie können im Namen anderer Personen buchen. Die Bestätigung wird an Ihre E-Mail-Adresse gesendet, und Sie sind dafür verantwortlich, die Tickets und Informationen an den Reisenden weiterzuleiten."
      },
      {
        question: "Welche Informationen werden für eine Buchung benötigt?",
        answer: "Wir benötigen in der Regel Ihren vollständigen Namen, Ihre E-Mail-Adresse und Ihre Telefonnummer, um eine Buchung zu sichern. Für einige Touren können zusätzliche Informationen wie Passdaten oder Alter erforderlich sein."
      },
      {
        question: "Ich habe keine Bestätigungs-E-Mail erhalten. Was soll ich tun?",
        answer: "Bitte überprüfen Sie zunächst Ihren Spam- oder Junk-Ordner. Falls die E-Mail dort nicht zu finden ist, haben Sie möglicherweise eine falsche E-Mail-Adresse eingegeben. Bitte kontaktieren Sie unseren Kundensupport mit Ihrer Buchungsreferenznummer oder Ihrem Namen, und wir helfen Ihnen bei der Lösung des Problems."
      },
      {
        question: "Kann ich nach der Bestätigung Änderungen an meiner Buchung vornehmen?",
        answer: "Buchungsänderungen hängen von der Richtlinie der jeweiligen Tour ab. Einige Buchungen können geändert werden, während andere endgültig sind. Bitte überprüfen Sie die Produktseite oder kontaktieren Sie den Kundensupport für Hilfe."
      },
      {
        question: "Was ist ein Kombi-Ticket?",
        answer: "Ein Kombi-Ticket ist ein Paket aus Tickets für zwei oder mehr Attraktionen oder Touren, die zusammen zu einem ermäßigten Preis verkauft werden. Es ist eine großartige Möglichkeit, Geld zu sparen und Ihre Reiseroute effizient zu planen."
      },
      {
        question: "Wie verwende ich mein mobiles Ticket?",
        answer: "Zeigen Sie einfach den QR-Code oder Barcode auf Ihrem Smartphone am Eingang der Attraktion oder Ihrem Reiseleiter vor. Eine gedruckte Kopie ist nicht erforderlich."
      }
    ]
  },
  {
    category: "Zahlungen & Erstattungen",
    faqs: [
      {
        question: "Sind Tickets erstattungsfähig?",
        answer: "Die Erstattungsrichtlinien variieren je nach Tour. Die meisten unserer Tickets sind vollständig erstattungsfähig, wenn sie innerhalb des kostenlosen Stornierungszeitraums storniert werden. Die spezifischen Erstattungsdetails sind auf jeder Produktseite und in Ihrer Buchungsbestätigung aufgeführt."
      },
      {
        question: "Kann ich meine Tickets stornieren oder umbuchen?",
        answer: "Ja, Sie können die meisten Tickets bis zu 8 Stunden vor der geplanten Aktivitätszeit kostenlos stornieren. Für eine Umbuchung müssen Sie Ihre ursprüngliche Buchung stornieren und eine neue vornehmen. Bitte überprüfen Sie die spezifische Richtlinie für Ihre gewählte Aktivität."
      },
      {
        question: "Ist meine Zahlung sicher?",
        answer: "Ja, alle Zahlungen werden über eine sichere, verschlüsselte Verbindung verarbeitet. Wir speichern Ihre Kreditkarteninformationen nicht auf unseren Servern, sodass Ihre Daten immer sicher sind."
      },
      {
        question: "Kann ich in einer anderen Währung bezahlen?",
        answer: "Ja, unsere Website unterstützt mehrere Währungen. Sie können Ihre bevorzugte Währung oben auf der Seite ändern. Ihre Karte wird in US-Dollar belastet; den genauen Betrag sehen Sie an der Kasse, bevor Sie bezahlen."
      },
      {
        question: "Gibt es versteckte Gebühren?",
        answer: "Der auf der Produktseite angezeigte Preis ist der Endpreis. Er beinhaltet alle Steuern und Gebühren, sofern nicht anders angegeben. Wir setzen auf transparente Preisgestaltung, sodass Sie beim Checkout nicht von zusätzlichen Kosten überrascht werden."
      },
      {
        question: "Ich habe einen Rabattcode. Wie verwende ich ihn?",
        answer: "Sie können Ihren Rabattcode auf der Checkout-Seite eingeben. Es gibt eine Option zur Eingabe Ihres Codes, und der Rabatt wird auf Ihren Gesamtpreis angewendet."
      },
      {
        question: "Welche Zahlungsmethoden akzeptieren Sie?",
        answer: "Wir akzeptieren gängige Kredit- und Debitkarten, einschließlich Visa, MasterCard und American Express. Geeignete Wallet-Optionen werden beim Checkout sicher von Stripe angezeigt."
      },
    ]
  },
  {
    category: "Touren & Aktivitäten",
    faqs: [
      {
        question: "Welche Sprachen sprechen die Reiseleiter?",
        answer: "Unsere Reiseleiter sind sachkundig und mehrsprachig. Die für eine bestimmte Tour angebotenen Sprachen sind auf der Produktseite der Tour aufgeführt. Englisch ist bei allen Touren verfügbar, und viele bieten auch Spanisch, Französisch, Deutsch und mehr an."
      },
      {
        question: "Was passiert, wenn meine Tour vom Anbieter storniert wird?",
        answer: "Im seltenen Fall, dass eine Tour vom Anbieter storniert wird, werden wir Sie umgehend benachrichtigen und eine vollständige Erstattung veranlassen. Wir helfen Ihnen auch, eine geeignete Alternative für Ihre Reise zu finden."
      },
      {
        question: "Sind die Touren für Menschen mit Behinderungen zugänglich?",
        answer: "Die Barrierefreiheit variiert je nach Tour. Wir stellen auf jeder Produktseite detaillierte Informationen zur Barrierefreiheit bereit. Wenn Sie besondere Bedürfnisse haben, empfehlen wir, unser Support-Team vor der Buchung zu kontaktieren, um sicherzustellen, dass die Tour für Sie geeignet ist."
      },
      {
        question: "Was sollte ich auf meine Tour mitnehmen?",
        answer: "Was Sie mitnehmen sollten, hängt von der Tour ab. Wir empfehlen generell bequeme Schuhe, eine Wasserflasche und wetterangepasste Kleidung. Spezifische Empfehlungen finden Sie im Abschnitt 'Was Sie mitnehmen sollten' auf jeder Produktseite."
      },
      {
        question: "Sind Speisen und Getränke im Tourpreis inbegriffen?",
        answer: "Sofern nicht in den Tourdetails angegeben, sind Speisen und Getränke nicht inbegriffen. Bitte überprüfen Sie den Abschnitt 'Was ist inbegriffen' auf der Produktseite für eine vollständige Liste der enthaltenen Leistungen."
      },
      {
        question: "Wie finde ich den Treffpunkt für meine Tour?",
        answer: "Der genaue Treffpunkt und eine Karte werden in Ihrer Buchungsbestätigungs-E-Mail bereitgestellt. Wir empfehlen, mindestens 15 Minuten vor Beginn am Treffpunkt einzutreffen."
      },
      {
        question: "Kann ich meine Kinder auf die Tour mitnehmen?",
        answer: "Die Kinderfreundlichkeit variiert je nach Tour. Viele unserer Touren sind für alle Altersgruppen geeignet, während einige Altersbeschränkungen haben können. Bitte überprüfen Sie die Produktseite für Details und eventuelle Sondertarife für Kinder."
      },
      {
        question: "Was passiert, wenn ich zu spät zu meiner Tour komme?",
        answer: "Tourveranstalter halten sich an einen strikten Zeitplan. Wenn Sie zu spät kommen, können Sie möglicherweise nicht an der Tour teilnehmen, und es wird keine Erstattung gewährt. Wir empfehlen dringend, pünktlich zu erscheinen."
      }
    ]
  },
  {
    category: "Kundenservice",
    faqs: [
      {
        question: "Wie kann ich den Kundensupport kontaktieren?",
        answer: "Sie können unser Kundensupport-Team über unser Kontaktformular auf der Seite 'Kontakt', telefonisch oder über unsere Live-Chat-Funktion erreichen. Unser Team ist von 8:30 bis 17:00 Uhr OEZ erreichbar."
      },
      {
        question: "Was sind Ihre Kundenservice-Zeiten?",
        answer: "Unser Kundenservice ist von 8:30 bis 17:00 Uhr OEZ, Montag bis Freitag, erreichbar. Wir bemühen uns, alle Anfragen innerhalb von 2 Werktagen zu beantworten."
      },
      {
        question: "Wo kann ich Bewertungen über Ihr Unternehmen lesen?",
        answer: "Sie finden unsere Kundenbewertungen im Bewertungsbereich unserer Website sowie auf Plattformen wie Tripadvisor. Wir sind stolz auf unsere hohe Kundenzufriedenheitsbewertung."
      },
      {
        question: "Was ist Ihre Datenschutzrichtlinie?",
        answer: "Unsere Datenschutzrichtlinie beschreibt, wie wir Ihre persönlichen Daten erfassen, verwenden und schützen. Sie finden die vollständige Richtlinie im Footer unserer Website. Wir sind dem Schutz Ihrer Daten und Privatsphäre verpflichtet."
      },
      {
        question: "Wie erhalte ich eine Rechnung für meine Buchung?",
        answer: "Ihre Buchungsbestätigungs-E-Mail dient als Rechnung. Wenn Sie eine detailliertere Rechnung benötigen, kontaktieren Sie bitte unser Kundensupport-Team mit Ihren Buchungsdetails."
      },
    ]
  },
  {
    category: "Allgemeine Informationen",
    faqs: [
      {
        question: "Wo befindet sich Ihr Unternehmen?",
        answer: "Unser Hauptsitz befindet sich in Ägypten. Als Online-Plattform sind wir jedoch weltweit tätig und bieten Touren und Erlebnisse in vielen wichtigen Reisezielen weltweit an."
      },
      {
        question: "Wie erstelle ich ein Konto?",
        answer: "Sie können ganz einfach ein Konto auf unserer 'Registrieren'-Seite erstellen. Mit einem Konto können Sie Ihre Buchungen verwalten, Ihre Lieblingstouren speichern und den Checkout-Prozess beschleunigen."
      },
      {
        question: "Kann ich Affiliate-Partner werden?",
        answer: "Ja, wir haben ein Affiliate-Programm für Reiseblogger und Partner. Bitte besuchen Sie unsere Seite 'Karriere' oder 'Kontakt' für weitere Informationen zur Partnerschaft mit uns."
      },
      {
        question: "Wie bleibe ich über neue Touren und Angebote informiert?",
        answer: "Sie können sich für unseren Newsletter am Ende unserer Website anmelden, um die neuesten Updates zu neuen Touren, exklusiven Angeboten und Reiseinspirationen direkt in Ihrem Posteingang zu erhalten."
      },
      {
        question: "Bieten Sie private Touren an?",
        answer: "Ja, wir bieten eine Auswahl an privaten Touren für ein persönlicheres Erlebnis an. Sie finden diese Optionen, indem Sie Ihre Suche auf unserer Website filtern oder unser Team für eine individuelle Reiseroute kontaktieren."
      },
      {
        question: "Was ist ein City Pass?",
        answer: "Ein City Pass gewährt Ihnen Zugang zu mehreren Attraktionen und öffentlichen Verkehrsmitteln zu einem Festpreis, in der Regel für eine bestimmte Anzahl von Tagen. Es ist eine bequeme und kostengünstige Möglichkeit, eine Stadt zu erkunden."
      },
    ]
  }
];

/**
 * The questions exist in English and German. The other languages show the English text,
 * marked as English for screen readers and translation tools, until an approved version is written.
 */
export function faqsFor(locale: string): { language: 'en' | 'de'; categories: FaqCategory[] } {
  return locale === 'de' ? { language: 'de', categories: GERMAN } : { language: 'en', categories: ENGLISH };
}
