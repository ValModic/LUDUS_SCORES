/* Nastavitve vira podatkov.
   GOOGLE_API_KEY: ključ iz Google Cloud Console (Google Sheets API).
   V Google Cloud ga OBVEZNO omeji: Application restrictions = Websites (https://valmodic.github.io/*)
   in API restrictions = samo Google Sheets API. Brez omejitve ga lahko vsak uporabi.
   Če je prazen, stran bere samo ./data/sheets.json. */
window.LUDUS_CONFIG = {
  GOOGLE_API_KEY: '', /* prazno = stran bere samo ./data/sheets.json (posodablja ga GitHub Actions) */
  SPREADSHEET_IDS: [
    '1QQPWH7mWrXT3Ps5hj54lgqTwiOK2XcDL6GjuTlIysSk',
    '1sme5933ryXPOz0WtMZi9EerWJIfTpMeGTkVLIihL97k',
    '1MkmzV9qkxEVx2uX-zlMdLhQSYCcST2YdOlTVieNriXE',
    '1i9ZybmQahRQLGwn8k07fx83JyQT46dR684n9318zXgI',
    '1Zm8WaBjK1eB6csZhS1A5hbrHM8ichMj0YpmKU-qe-SE',
    '1Xl62gC_dKISsLtHoEtLr2L_kwp-AwnwdvZNY9cA5reQ'
  ],
  SPREADSHEET_IDS_Z: [
    '11otSPyAOsuVbLgpsEnytrbq1ee6822nPFsUHZK1X9mo',
    '1w6_Jq_6EOS7XT6hn4GFFvT0EHHJBJumJ10DWJmmr_to',
    '1lTxytVBmor4WI23Vga2XZXprPGS1V9c3KcaS0a_eXO8'
  ],
  API_ENDPOINT: 'https://ludus-scores.modic-val.workers.dev/api/sheets', /* Cloudflare Pages Function; če ni dosegljiva, se uporabi data/sheets.json */
  PUSH_PUBLIC: 'BK9TbjFHmy2dJsQqc6f7yFhrvC3COfBMnCOI0qiLghGfnTY7awQt2EspiPmbWcNR9xxjl6tWzj3uTysuAcl63_0', /* javni VAPID ključ za obvestila (zasebni je skrivnost Workerja) */
  REFRESH_MIN: 1
};
