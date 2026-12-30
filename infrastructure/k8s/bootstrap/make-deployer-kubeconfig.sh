#!/usr/bin/env bash
# Builds the kubeconfig that GitHub Actions deploys with, from the
# namespace-scoped `nexora-deployer` ServiceAccount (bootstrap/deployer.yaml),
# and prints it base64-encoded - the exact value of the KUBE_CONFIG secret.
#
# Run it on the k3s server, as an admin, AFTER applying bootstrap/:
#
#   sudo KUBECONFIG=/etc/rancher/k3s/k3s.yaml \
#     bash infrastructure/k8s/bootstrap/make-deployer-kubeconfig.sh \
#     https://YOUR_SERVER_IP_OR_DNS:6443 > kube_config.b64
#
# The argument is the API server address AS SEEN FROM THE INTERNET (GitHub's
# runners connect to it). It must be covered by the API server certificate:
# the node's own IP is covered automatically; a DNS name must be listed under
# `tls-san` in /etc/rancher/k3s/config.yaml.
#
# The output is a credential. Paste it into the GitHub secret, then delete the
# file (`shred -u kube_config.b64`). Nothing is written to disk by this script.
set -euo pipefail

SERVER_URL="${1:-}"
NAMESPACE="nexora"
SECRET_NAME="nexora-deployer-token"
CLUSTER_NAME="nexora"
USER_NAME="nexora-deployer"

if [[ -z "${SERVER_URL}" || "${SERVER_URL}" != https://* ]]; then
  echo "usage: $0 https://<server-ip-or-dns>:6443" >&2
  exit 2
fi

# k3s ships kubectl as `k3s kubectl`; use a standalone kubectl when present.
if command -v kubectl >/dev/null 2>&1; then
  KUBECTL=(kubectl)
elif command -v k3s >/dev/null 2>&1; then
  KUBECTL=(k3s kubectl)
else
  echo "error: neither kubectl nor k3s found in PATH" >&2
  exit 1
fi

# The token controller fills the Secret a moment after it is created.
TOKEN_B64=""
for _ in $(seq 1 30); do
  TOKEN_B64="$("${KUBECTL[@]}" -n "${NAMESPACE}" get secret "${SECRET_NAME}" \
    -o jsonpath='{.data.token}' 2>/dev/null || true)"
  [[ -n "${TOKEN_B64}" ]] && break
  sleep 1
done
if [[ -z "${TOKEN_B64}" ]]; then
  echo "error: secret ${NAMESPACE}/${SECRET_NAME} has no token yet." >&2
  echo "       Did you run: kubectl apply -k infrastructure/k8s/bootstrap ?" >&2
  exit 1
fi

CA_B64="$("${KUBECTL[@]}" -n "${NAMESPACE}" get secret "${SECRET_NAME}" \
  -o jsonpath='{.data.ca\.crt}')"
TOKEN="$(printf '%s' "${TOKEN_B64}" | base64 -d)"

# Assemble the kubeconfig in memory and emit it base64-encoded on one line.
cat <<EOF | base64 | tr -d '\n'
apiVersion: v1
kind: Config
clusters:
  - name: ${CLUSTER_NAME}
    cluster:
      server: ${SERVER_URL}
      certificate-authority-data: ${CA_B64}
contexts:
  - name: ${USER_NAME}@${CLUSTER_NAME}
    context:
      cluster: ${CLUSTER_NAME}
      namespace: ${NAMESPACE}
      user: ${USER_NAME}
current-context: ${USER_NAME}@${CLUSTER_NAME}
users:
  - name: ${USER_NAME}
    user:
      token: ${TOKEN}
EOF
echo
