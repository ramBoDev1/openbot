# DGX Spark inference smoke test

A standalone first stage for a GB10 Spark: **local client → LiteLLM → vLLM → Nemotron 3.5 Lightning NVFP4**. This does not execute or modify OpenBot, ship the Next.js UI, implement authentication for multiple tenants, or expose a public endpoint. No cloud fallback is configured. An initial image/model download needs internet; this is not an air-gap certification.

## Run on Spark

Use Docker Compose v2.30 or later (GPU support), NVIDIA Container Toolkit, network access for initial downloads, and Python 3 for the client test. Run the following from this directory:

```sh
umask 077
(set -C; key=$(openssl rand -hex 32) && sed "s/^LITELLM_MASTER_KEY=$/LITELLM_MASTER_KEY=sk-$key/" .env.example > .env)
```

Both image indexes in `.env.example` were checked for linux/arm64. The pinned vLLM candidate is a snapshot of the `nightly` tag listed in the [vLLM Spark GB10 recipe](https://recipes.vllm.ai/nvidia/NVIDIA-Nemotron-3.5-Lightning-30B-A3B-BF16?hardware=dgx_spark_gb10); a matching manifest is not proof the model boots. If replacing it, pin a reviewed ARM64 digest and rerun the smoke test. This stack does not install Docker; run it on a test Spark or during a maintenance window so GPU memory pressure does not affect other workloads.

```sh
docker compose config --quiet
docker compose pull
docker compose up -d
docker compose ps
set -a; . ./.env; set +a
python3 smoke.py --base "http://127.0.0.1:${SPARK_PROXY_PORT:-4000}/v1"
```

The first load may take time. If vLLM does not become healthy, inspect `docker compose logs vllm` and the ARM64 image, GPU runtime and GB10 flags. The official recipe's Docker example uses wider host privileges. This scaffold intentionally does not grant privileged mode or host IPC; if the selected build fails under reduced privileges, diagnose it on a test Spark rather than relaxing the production host. Conservative initial limits are 8K context and four sequences. DSpark is not enabled in this baseline.

The proxy listens on loopback only. For another device on the LAN, forward over SSH (adjust the server host and port to match your Spark):

```sh
ssh -N -L 4000:127.0.0.1:4000 spark-user@SPARK_LAN_IP
```

There is no browser-facing API or multi-tenant auth. Keep the master key on a trusted server or test client; never embed it in Next.js client-side code. vLLM is not published. To verify that an upstream outage fails rather than falling back, run this only in the disposable test stack after the normal smoke test:

```sh
docker compose stop vllm
python3 smoke.py --base "http://127.0.0.1:${SPARK_PROXY_PORT:-4000}/v1" --expect-unavailable
docker compose start vllm
```

Stop the stack with `docker compose down`, without `-v` if you want to retain downloaded weights.

## Integration gate

Before integrating this fork with a separate branded SaaS, confirm in writing that the intended development, hosting, embedding and customer access are covered under the [OpenBot commercial terms](https://openbot.run/commercial-license). Do not infer permission from paid seats alone. Decide whether externally hosted accounts/signaling are acceptable; local inference does not make OpenBot itself offline. After both are resolved, prove a single authenticated browser turn through a documented OpenBot provider adapter (OpenCode or Pi custom endpoint), then add UI and isolation. Keep the LiteLLM key server-side and use synthetic data until the integration is cleared.

## Validation status

The smoke script checks unauthorized access, SSE final text, one harmless tool round-trip, and an optional no-fallback outage. Run `python3 -m unittest -v test_smoke.py` to exercise the smoke client against the bundled mock without Docker or a GPU. Mock and structural checks on a cloud machine are not a substitute for a run on the actual Spark. No live gateway, inference performance, or OpenBot compatibility is claimed here.
