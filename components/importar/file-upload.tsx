"use client"

import { useCallback, useState } from "react"
import { Card } from "@/components/ui/card"
import { Upload, FileText, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useToast } from "@/hooks/use-toast"

interface FileUploadProps {
  onFileLoaded: (content: string, fileName: string) => void
}

export function FileUpload({ onFileLoaded }: FileUploadProps) {
  const { toast } = useToast()
  const [isDragging, setIsDragging] = useState(false)
  const [fileName, setFileName] = useState<string | null>(null)

  const handleFile = useCallback(
    (file: File) => {
      if (!file.name.endsWith(".csv") && !file.name.endsWith(".txt")) {
        toast({
          title: "Formato no válido",
          description: "Solo se aceptan archivos .csv o .txt",
          variant: "destructive",
        })
        return
      }

      const reader = new FileReader()
      reader.onload = (e) => {
        const content = e.target?.result as string
        setFileName(file.name)
        onFileLoaded(content, file.name)
      }
      reader.readAsText(file, "UTF-8")
    },
    [onFileLoaded, toast],
  )

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault()
      setIsDragging(false)
      const file = e.dataTransfer.files[0]
      if (file) handleFile(file)
    },
    [handleFile],
  )

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    setIsDragging(true)
  }, [])

  const handleDragLeave = useCallback(() => {
    setIsDragging(false)
  }, [])

  const handleInputChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0]
      if (file) handleFile(file)
    },
    [handleFile],
  )

  const handleClear = () => {
    setFileName(null)
  }

  if (fileName) {
    return (
      <Card className="flex items-center justify-between border-income/30 bg-income/5 p-4">
        <div className="flex items-center gap-3">
          <FileText className="h-5 w-5 text-income" />
          <div>
            <p className="text-sm font-medium">{fileName}</p>
            <p className="text-xs text-muted-foreground">Archivo cargado correctamente</p>
          </div>
        </div>
        <Button variant="ghost" size="icon" onClick={handleClear}>
          <X className="h-4 w-4" />
        </Button>
      </Card>
    )
  }

  return (
    <Card
      className={`flex cursor-pointer flex-col items-center justify-center border-2 border-dashed p-10 transition-colors ${
        isDragging ? "border-primary bg-primary/5" : "border-border hover:border-muted-foreground/50"
      }`}
      onDrop={handleDrop}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onClick={() => document.getElementById("csv-input")?.click()}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") document.getElementById("csv-input")?.click()
      }}
    >
      <Upload className="mb-3 h-8 w-8 text-muted-foreground" />
      <p className="text-sm font-medium">Arrastra tu archivo CSV aqui</p>
      <p className="mt-1 text-xs text-muted-foreground">o hace click para seleccionar un archivo</p>
      <p className="mt-3 text-xs text-muted-foreground">Formatos: .csv, .txt - Delimitadores: coma, punto y coma, tab</p>
      <input
        id="csv-input"
        type="file"
        accept=".csv,.txt"
        className="hidden"
        onChange={handleInputChange}
      />
    </Card>
  )
}
