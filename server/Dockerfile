FROM golang:1.27-alpine AS build
WORKDIR /src
COPY go.mod go.sum* ./
RUN go mod download
COPY . .
ARG COMMIT=dev
RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w -X main.commit=$COMMIT" -o /out/area ./cmd/area

FROM gcr.io/distroless/static-debian12:nonroot
COPY --from=build /out/area /area
USER nonroot:nonroot
EXPOSE 8080
ENTRYPOINT ["/missing"]
