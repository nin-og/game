FROM rust:1.83-slim AS builder
WORKDIR /app
COPY Cargo.toml ./
COPY src ./src
RUN cargo build --release

FROM debian:bookworm-slim
COPY --from=builder /app/target/release/frostline-room-server /usr/local/bin/frostline-room-server
ENV PORT=8787
EXPOSE 8787
CMD ["frostline-room-server"]
