# A form's fallback

Use this when the person wants a form's messages to have a second place to go. `forms.md`, beside this file, has the form itself.

A form service can stop taking messages: a plan runs out, a key is deleted, the service is down. The visitor then sees an error and the owner never hears of it. A `fallback` is a second place for the message: a second form service, or a second account at the same one. Offer it when the form matters to the business. Don't add one unasked.

```json
{
  "forms": {
    "contact": {
      "endpoint": "https://api.web3forms.com/submit",
      "fields": [
        { "name": "email", "label": "Email", "type": "email", "required": true },
        { "name": "message", "label": "Message", "type": "long-text", "required": true },
        { "name": "access_key", "type": "hidden", "value": "<key>" }
      ],
      "fallback": {
        "endpoint": "https://formspree.io/f/abc123",
        "fields": [{ "name": "source", "type": "hidden", "value": "fallback" }]
      }
    }
  }
}
```

- `endpoint` is the second address. `fields` holds only `hidden` fields: the fixed values the second place asks for, such as its own key. What the visitor typed is sent as it is.
- A form with a fallback is sent by a small script, the only one a form has. When the first address refuses the message or doesn't answer, the same message goes to the fallback, with one more field, `carapace_note`, that tells the owner the main form may not have taken it. When both fail, the visitor is told it wasn't sent, and what they typed stays in the form.
- With scripts off the form posts the plain way, to `endpoint` only.
- Both services must answer a form sent by a script, and both addresses are https. Their docs say so under "AJAX" or "JavaScript". Web3Forms and Formspree both do. A CRM's form address often doesn't: there the script can't read the answer, so every message would go to both places. Leave the fallback out.
- At the same service, the fallback needs the key of a second account. The same address with no fixed value of its own is the same place twice, which the check refuses. A fallback's field can't reuse the name of a field the visitor fills in.
- After it is sent, the visitor goes to `thanks` when the form has one, and otherwise reads "Thank you. Your message was sent." under the form. The words are `formSent` and `formFailed` in the site's words.

Tell the person to send themselves one message after the site is live, and to look in both places: it should arrive at the first only. If it arrives at both, the first service doesn't answer a script, so take the fallback out.
