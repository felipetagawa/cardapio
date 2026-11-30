import Image from "next/image"

export function Header() {
    return (
        <header className="w-full bg-zinc-900">
            <div className="w-full flex flex-col items-center px-4 py-5 md:py-10 bg-black/50">
                <Image
                    src="/assets/pastelLogo.jpg"
                    alt="Logo Japa Pastel"
                    width={96}
                    height={96}
                    priority
                    className="w-20 h-20 md:w-24 md:h-24 rounded-full shadow-lg object-cover"
                />
                <h1 className="text-3xl md:text-4xl mt-3 font-bold text-white">Japa Pastel</h1>
                <span className="text-white font-medium">José Bonifácio - SP</span>
                <div className="bg-green-600 px-4 py-1 rounded-lg mt-3">
                    <span className="text-white font-medium">Quinta a domingo · 18:00 às 23:00</span>
                </div>
            </div>
        </header>
    )
}
