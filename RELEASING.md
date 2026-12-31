# Releasing

1. Set the new version in `manifest.json` and `package.json`, then push to `main`.
2. Publish a GitHub release tagged `v<version>`, for example `gh release create v0.2.0 --generate-notes`.

The release workflow runs the tests, attaches `pr-quiz-gate.zip` to the release, and submits it to the Chrome Web Store.
Store users get the update after Google's review passes. Pre-releases only get the zip.

## Set up the store (once)

The store steps are skipped until `CWS_EXTENSION_ID` is set.

1. Register at the [developer dashboard](https://chrome.google.com/webstore/devconsole) and turn on 2-step verification.
2. Upload the first zip by hand, fill in the Store listing and Privacy tabs, and submit it. The API cannot create new items.
3. Create the service account. No key file is needed: GitHub signs in with a short-lived token that works only for this repository.

   ```sh
   PROJECT=your-project-id
   REPO=zereight/pr-quiz-gate
   NUMBER=$(gcloud projects describe $PROJECT --format='value(projectNumber)')
   gcloud services enable chromewebstore.googleapis.com iamcredentials.googleapis.com --project=$PROJECT
   gcloud iam service-accounts create cws-publisher --project=$PROJECT
   gcloud iam workload-identity-pools create github --location=global --project=$PROJECT
   gcloud iam workload-identity-pools providers create-oidc github --location=global --project=$PROJECT \
     --workload-identity-pool=github --issuer-uri=https://token.actions.githubusercontent.com \
     --attribute-mapping=google.subject=assertion.sub,attribute.repository=assertion.repository \
     --attribute-condition="assertion.repository=='$REPO'"
   gcloud iam service-accounts add-iam-policy-binding cws-publisher@$PROJECT.iam.gserviceaccount.com --project=$PROJECT \
     --role=roles/iam.workloadIdentityUser \
     --member="principalSet://iam.googleapis.com/projects/$NUMBER/locations/global/workloadIdentityPools/github/attribute.repository/$REPO"
   ```

4. Add the service account email under **Account** in the developer dashboard.
5. Set the repository variables. None of them are secret.

   ```sh
   gh variable set CWS_PUBLISHER_ID --body "<publisher ID from the dashboard>"
   gh variable set GCP_SERVICE_ACCOUNT --body "cws-publisher@$PROJECT.iam.gserviceaccount.com"
   gh variable set GCP_WORKLOAD_IDENTITY_PROVIDER --body "projects/$NUMBER/locations/global/workloadIdentityPools/github/providers/github"
   gh variable set CWS_EXTENSION_ID --body "<extension ID>"
   ```
