// GSC Gets on Railway (Infrastructure as Code; replaces the old railway.json).
//
//   railway config plan     preview what would change (changes nothing)
//   railway config apply    apply it to the linked project
//
// One service built from the Dockerfile, with the SQLite database on a volume at /data.
// Keep it at one replica: SQLite is a single file and cannot be shared between copies.
// Variables are not managed here (this repo is public): OWNER_EMAIL, OWNER_PASSWORD and the
// Google OAuth keys are set on the service in Railway, never in this file.
import { defineRailway, github, project, service, volume } from "railway/iac";

const REGION = "us-east4-eqdc4a";

export default defineRailway(() => {
  const data = volume("gsc-gets-volume", {
    region: REGION,
    sizeMB: 50000,
    allowOnlineResize: true,
    alerts: { usage: { "80": {}, "95": {}, "100": {} } },
  });

  const app = service("gsc-gets", {
    source: github("lemur001/gsc-gets", { branch: "main", checkSuites: false }),
    build: { builder: "DOCKERFILE", dockerfilePath: "Dockerfile" },
    // Restart-on-failure (10 retries) and no sleeping are Railway's defaults, so they are not
    // repeated here. A missing volume is caught by docker-entrypoint.sh, which refuses to start.
    deploy: {
      healthcheckPath: "/api/health",
      healthcheckTimeout: 300,
    },
    replicas: { [REGION]: 1 },
    volumeMounts: { "/data": data },
  });

  return project("gsc-gets", {
    variables: { managed: false },
    resources: [app, data],
  });
});
