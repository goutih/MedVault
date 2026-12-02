/* =========================================================
   MedVault – shared configuration
   Form definitions live here so the registration page and
   the admin review page always describe the same fields.
   ========================================================= */
window.MV = window.MV || {};

MV.config = {
  // Set this to your Express API (e.g. "http://localhost:5000/api") to send
  // data to the backend. Leave it as null to keep everything in the browser
  // (localStorage), which is handy for demos and frontend-only work.
  API_BASE: null,

  MAX_FILE_MB: 5,
  ALLOWED_FILE_TYPES: ["application/pdf", "image/jpeg", "image/png"],

  STATES: [
    "Abia",
    "Adamawa",
    "Akwa Ibom",
    "Anambra",
    "Bauchi",
    "Bayelsa",
    "Benue",
    "Borno",
    "Cross River",
    "Delta",
    "Ebonyi",
    "Edo",
    "Ekiti",
    "Enugu",
    "FCT (Abuja)",
    "Gombe",
    "Imo",
    "Jigawa",
    "Kaduna",
    "Kano",
    "Katsina",
    "Kebbi",
    "Kogi",
    "Kwara",
    "Lagos",
    "Nasarawa",
    "Niger",
    "Ogun",
    "Ondo",
    "Osun",
    "Oyo",
    "Plateau",
    "Rivers",
    "Sokoto",
    "Taraba",
    "Yobe",
    "Zamfara",
  ],

  STATUS_LABELS: {
    under_review: "Under review",
    needs_info: "Needs info",
    approved: "Approved",
    rejected: "Rejected",
  },
};

/* Admin account section is identical for both organisation types. */
const ADMIN_SECTION = {
  id: "admin",
  title: "Admin account",
  sub: "This person manages staff accounts and is the main contact for verification.",
  fields: [
    {
      name: "adminName",
      label: "Full name",
      placeholder: "e.g. Ada Okafor",
      required: true,
    },
    {
      name: "adminEmail",
      label: "Work email",
      type: "email",
      placeholder: "ada@yourorg.ng",
      required: true,
      rule: "email",
    },
    {
      name: "adminPhone",
      label: "Phone number",
      type: "tel",
      placeholder: "0803 000 0000",
      required: true,
      rule: "phone",
    },
    {
      name: "adminTitle",
      label: "Job title",
      placeholder: "e.g. Operations manager",
      required: true,
    },
    {
      name: "password",
      label: "Password",
      type: "password",
      placeholder: "At least 8 characters",
      required: true,
      rule: "password",
      private: true,
      hint: "Use 8+ characters with at least one letter and one number.",
    },
    {
      name: "confirmPassword",
      label: "Confirm password",
      type: "password",
      placeholder: "Re-enter password",
      required: true,
      rule: "match:password",
      private: true,
      requiredMsg: "Re-enter your password",
    },
  ],
};

MV.config.FORMS = {
  pharmacy: {
    label: "Pharmacy",
    title: "Register your pharmacy",
    sub: "Takes about five minutes. Have your PCN licences ready to upload.",
    nameField: "orgName",
    expiryField: "licenceExpiry",
    sections: [
      {
        id: "org",
        title: "Pharmacy details",
        sub: "Shown to hospitals once you are verified.",
        fields: [
          {
            name: "orgName",
            label: "Pharmacy name",
            placeholder: "e.g. Greenfield Pharmacy Ltd",
            required: true,
          },
          {
            name: "cac",
            label: "CAC registration number",
            placeholder: "RC 1234567",
            required: true,
            rule: "cac",
          },
          {
            name: "phone",
            label: "Phone number",
            type: "tel",
            placeholder: "0803 000 0000",
            required: true,
            rule: "phone",
          },
          {
            name: "email",
            label: "Email address",
            type: "email",
            placeholder: "info@greenfield.ng",
            required: true,
            rule: "email",
          },
          {
            name: "address",
            label: "Street address",
            placeholder: "12 Aba Road, GRA Phase 2",
            required: true,
            full: true,
          },
          {
            name: "state",
            label: "State",
            type: "select",
            options: "STATES",
            required: true,
          },
          {
            name: "lga",
            label: "LGA",
            placeholder: "e.g. Port Harcourt",
            required: true,
          },
        ],
      },
      {
        id: "licence",
        title: "Licences",
        sub: "We check these against the Pharmacy Council of Nigeria register. Expired licences cannot be approved.",
        fields: [
          {
            name: "licenceNo",
            label: "PCN premises licence number",
            placeholder: "e.g. PCN/PL/012345",
            required: true,
          },
          {
            name: "licenceExpiry",
            label: "Licence expiry date",
            type: "date",
            required: true,
            rule: "future",
          },
          {
            name: "leadName",
            label: "Superintendent pharmacist",
            placeholder: "Pharm. full name",
            required: true,
          },
          {
            name: "leadRegNo",
            label: "PCN registration number",
            placeholder: "e.g. PCN/045678",
            required: true,
          },
        ],
        uploads: [
          { name: "docPremises", label: "Premises licence" },
          { name: "docLead", label: "Pharmacist’s annual licence" },
        ],
      },
      ADMIN_SECTION,
    ],
    checklist: [
      "Premises licence number found on the PCN register",
      "Licence has not expired",
      "Superintendent pharmacist matches the PCN register",
      "Uploaded documents are readable and match the details entered",
    ],
  },

  hospital: {
    label: "Hospital",
    title: "Register your hospital",
    sub: "Takes about five minutes. Have your facility registration certificate ready to upload.",
    nameField: "orgName",
    expiryField: "licenceExpiry",
    sections: [
      {
        id: "org",
        title: "Hospital details",
        sub: "Pharmacies see these details when you send a hold request.",
        fields: [
          {
            name: "orgName",
            label: "Hospital or clinic name",
            placeholder: "e.g. Bayside Specialist Hospital",
            required: true,
          },
          {
            name: "facilityType",
            label: "Facility type",
            type: "select",
            required: true,
            options: [
              "Private hospital",
              "Public hospital",
              "Teaching hospital",
              "Clinic",
              "Specialist centre",
            ],
          },
          {
            name: "cac",
            label: "CAC registration number",
            placeholder: "RC 1234567",
            required: true,
            rule: "cac",
          },
          {
            name: "phone",
            label: "Phone number",
            type: "tel",
            placeholder: "0803 000 0000",
            required: true,
            rule: "phone",
          },
          {
            name: "email",
            label: "Email address",
            type: "email",
            placeholder: "info@baysidehospital.ng",
            required: true,
            rule: "email",
          },
          {
            name: "website",
            label: "Website",
            placeholder: "www.baysidehospital.ng",
            rule: "url",
          },
          {
            name: "address",
            label: "Street address",
            placeholder: "4 Stadium Road",
            required: true,
            full: true,
          },
          {
            name: "state",
            label: "State",
            type: "select",
            options: "STATES",
            required: true,
          },
          {
            name: "lga",
            label: "LGA",
            placeholder: "e.g. Obio/Akpor",
            required: true,
          },
        ],
      },
      {
        id: "licence",
        title: "Licences",
        sub: "Checked against your State Ministry of Health facility register.",
        fields: [
          {
            name: "licenceNo",
            label: "Facility registration number",
            placeholder: "e.g. RSMOH/HF/0789",
            required: true,
          },
          {
            name: "licenceExpiry",
            label: "Registration expiry date",
            type: "date",
            required: true,
            rule: "future",
          },
          {
            name: "leadName",
            label: "Medical director",
            placeholder: "Dr. full name",
            required: true,
          },
          {
            name: "leadRegNo",
            label: "MDCN folio number",
            placeholder: "e.g. MDCN/R/34567",
            required: true,
          },
        ],
        uploads: [
          { name: "docPremises", label: "Facility registration certificate" },
          { name: "docLead", label: "Medical director’s MDCN licence" },
        ],
      },
      ADMIN_SECTION,
    ],
    checklist: [
      "Facility registration found on the State Ministry of Health register",
      "Registration has not expired",
      "Medical director's MDCN folio number is valid",
      "Uploaded documents are readable and match the details entered",
    ],
  },
};
