FROM python:3.13-slim
WORKDIR /worker
COPY sql.py service.py ./
USER 65534:65534
CMD ["python3","-I","service.py"]

